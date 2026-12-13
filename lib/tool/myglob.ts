/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { Tool } from "@opencode/schema/tool"
import { Entry, globStream, Options as IFastGlobOptions } from "fast-glob"
import { stat } from "node:fs/promises"
import path from "node:path"
import picomatch from "picomatch"
import type { IPermissionRule } from "../effective-value/effective-value.js"
import { effectivePermission, readPermissionLayers } from "../effective-value/effective-value.js"
import { EnumOutputFormat, formatRejectionMessage, formatSearchContent, toPosixRelative } from "../output-format.js"
import { OPENCODE_EXTERNAL_DIRECTORY_ACTION, OPENCODE_GLOB_ACTION } from "../types/opencode-const.js"
import { TOOL_NAME_MYGLOB } from "../types/plugin-const.js"
import {
	type IOpenCodePluginContext,
	type IOpenCodeToolDefinition,
	type IOpenCodeToolError,
	typeOpenCodeToolDefinition,
} from "../types/opencode.js"
import {
	IMyGlobInput,
	INormalizeSearchOptions,
	ISearchOptions,
	MyGlobInputSchema,
	MyGlobOutputSchema,
} from './myglob/schema.js'
import {
	EnumRejectionTrigger,
	IPermissionContext,
	IPermissionObservation,
	readEvidence,
} from '@/types/opencode-permission';
import { isToolError } from '@/opencode/error';
import { filterStringItems, resolveDeep, resolveLimit } from '@/util/options';

/** 目錄忽略原因 (Ignore Reason)：指出搜尋目標被忽略規則 (Ignore Rule) 攔下的種類 */
enum EnumIgnoreReason
{
	/** 版本控制 (VCS) 中繼資料目錄 `.git` 一律排除 */
	VCS = "vcs",
	/** 未指定 hidden 時，點開頭 (Dot Path) 目錄不搜尋 */
	HIDDEN = "hidden",
	/** 命中呼叫端提供的排除樣式 (Exclude Pattern) */
	EXCLUDE = "exclude",
}

/** `myglob` 工具掛載物 (Tool Mount)：工具定義與其權限評估觀察共用同一份狀態 */
export interface IMyGlobTool
{
	/** `myglob` 工具定義 (Tool Definition)；交由 `editor.add` 掛載 */
	readonly definition: IOpenCodeToolDefinition
	/** 逐次呼叫的權限評估觀察 (Permission Observation)，由 `evaluate` 鉤子寫入 */
	readonly observations: Map<string, IPermissionObservation>
}

/**
 * 以共用的比對語意建立路徑比對器 (Path Matcher)：
 * `dot` 使樣式可命中點開頭路徑段，`nonegate` 將前置 `!` 視為字面 (Literal) 而非否定 (Negate)，
 * 讓規則資源與排除樣式 (Exclude Pattern) 一律按完整路徑 (Full Path) 比對。
 */
const createGlobMatcher = (resource: string): ((target: string) => boolean) =>
	picomatch(resource, { dot: true, nonegate: true })

/**
 * 判斷規則是否命中本次請求：以 `createGlobMatcher` 與搜尋樣式共用同一套比對語意。
 * 僅用於產出拒絕說明，真正的授權判定始終交由 `permission.assert`。
 */
const ruleMatches = (rule: IPermissionRule, action: string, resources: readonly string[]): boolean =>
{
	if (rule.action !== action && rule.action !== "*") return false
	const matcher = createGlobMatcher(rule.resource)
	return resources.some((resource) => matcher(resource))
}

/** 恆被排除的版本控制 (VCS) 中繼資料樣式 (Ignore Pattern)：`.git` 目錄一律不搜尋 */
const IGNORE_PATTERN_VCS = "**/.git/**"
/** 未指定 hidden 時一併排除的點路徑 (Dot Path) 樣式 (Ignore Pattern) */
const IGNORE_PATTERN_HIDDEN = "**/.*"

/**
 * 以 `fast-glob` 的 `globStream` 搜尋 root 下符合樣式的絕對路徑 (Absolute Path)，
 * 逐項以非同步生成器 (Async Generator) 吐出串流結果：
 * 樣式解析（大括號展開、字元類別）交由套件處理，`hidden` 對應 `dot` 與點路徑負向樣式，
 * `follow` 對應 `followSymbolicLinks`，無權讀取的分支由 `suppressErrors` 略過而不中斷整次搜尋。
 *
 * `objectMode: true` 使串流以物件模式 (Object Mode) 回傳 `Entry`，
 * 取其中的 `path` 作為絕對路徑；上限與截斷 (Truncated) 判定交由呼叫端在收斂結果後處理。
 *
 * 排除規則與內建 glob 的 ripgrep 參數對齊：`.git` 目錄一律排除；
 * 未指定 `hidden` 時另以明確負向樣式排除點路徑 (Dot Path)，
 * 使顯式以點開頭的正向樣式不會覆寫隱藏檔過濾，並在套用上限前先縮小結果集。
 * 呼叫端的排除樣式 (Exclude Pattern) 追加在固定規則之後，命中任一項即不回傳。
 *
 * `deep` 對應 `fast-glob` 的同名選項，限制相對起始目錄的目錄層級 (Depth)；未指定時不設限。
 *
 * 樣式本身無效時由 `fast-glob` 拋出，轉為與內建 glob 相同的可修正訊息。
 */
async function* search(root: string, options: ISearchOptions): AsyncGenerator<Entry>
{
	const { pattern, exclude, hidden, follow, deep } = options
	try
	{
		let opts: IFastGlobOptions = {
			cwd: root,
			absolute: true,
			dot: hidden,
			followSymbolicLinks: follow,
			suppressErrors: true,
			objectMode: true,
			ignore: [
				IGNORE_PATTERN_VCS,
				...(hidden ? [] : [IGNORE_PATTERN_HIDDEN]),
				...exclude,
			],
			unique: true,
			markDirectories: true,
		}

		if (typeof deep === 'number')
		{
			opts.deep = deep
		}

		if (options.noShowFiles && options.showDirectories)
		{
			opts.onlyDirectories = true;
		}
		else if (!options.noShowFiles && !options.showDirectories)
		{
			opts.onlyFiles = true;
		}

		/**
		 * fast-glob 的 globStream 型別未依 `objectMode` 收窄項目型別（仍標為 `string | Buffer`），
		 * 物件模式 (Object Mode) 實際吐出的是帶 `path` 的 `Entry`，故以結構型別轉型後取路徑。
		 */
		const stream = globStream(pattern as string[], opts) as AsyncIterable<Entry>

		for await (const entry of stream) yield entry
	}
	catch (error)
	{
		throw new Error(`Invalid glob in pattern ${pattern.join(", ")}: ${String(error)}`)
	}
}

/** 判斷搜尋根目錄是否落在 Location 目錄之外，據以觸發外部目錄授權 (External Directory Authorization) */
const isOutsideLocation = (root: string, location: string): boolean =>
{
	const relative = path.relative(location, root)
	return relative !== "" && (relative.startsWith("..") || path.isAbsolute(relative))
}

/**
 * 取得樣式的靜態目錄前綴 (Static Directory Prefix)：
 * 逐區段 (Segment) 累積至第一個含萬用字元 (Magic) 的區段為止；
 * 區段之後屬比對語意，無法視為具體目錄。
 */
const literalDirectoryPrefix = (pattern: string): string =>
{
	const literal: string[] = []
	for (const segment of pattern.split(/[/\\]/))
	{
		if (!segment || /[*?[\]{}()!+@]/.test(segment)) break
		literal.push(segment)
	}
	return literal.join("/")
}

/** 目錄忽略原因的對外說明 (Detail)：回報可據以修正的具體理由 */
const IGNORE_REASON_DETAIL: Record<EnumIgnoreReason, string> =
	{
		[EnumIgnoreReason.VCS]: "the .git directory is always excluded",
		[EnumIgnoreReason.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
		[EnumIgnoreReason.EXCLUDE]: "the directory matches an exclude pattern",
	}

/**
 * 判斷搜尋目標目錄 (Target Directory) 是否落在忽略區域 (Ignored Region)：
 * 以 Location 相對路徑的區段攔截 `.git` 與點開頭 (Dot Path) 目錄，
 * 再以搜尋根目錄 (Root) 相對路徑比對呼叫端的排除樣式 (Exclude Pattern)。
 */
const ignoreReasonOf = (
	location: string,
	root: string,
	target: string,
	hidden: boolean,
	excludes: readonly string[],
): EnumIgnoreReason | undefined =>
{
	const segments = toPosixRelative(location, target).split("/")
	if (segments.some((segment) => segment === ".git")) return EnumIgnoreReason.VCS
	if (!hidden && segments.some((segment) => segment.startsWith(".") && segment !== "." && segment !== ".."))
	{
		return EnumIgnoreReason.HIDDEN
	}
	if (excludes.length > 0)
	{
		const relative = toPosixRelative(root, target)
		/**
		 * 目錄本身與其內容 (Contents) 分開比對：
		 * `dir/**` 這類樣式不覆蓋目錄本身，故再以 `<relative>/**` 攔截
		 * 「僅內容被排除、目錄本身仍可被指名」的情況。
		 */
		const excluded = excludes.some((pattern) =>
		{
			const tester = createGlobMatcher(pattern)
			return tester(relative) || tester(`${relative}/**`)
		})
		if (excluded) return EnumIgnoreReason.EXCLUDE
	}
	return undefined
}

/**
 * 還原以 JSON 字串 (JSON String) 傳入的樣式清單 (Pattern List)：
 * 呼叫端可能把陣列序列化後塞進字串欄位，僅在字串確實可解析為
 * JSON 陣列或字串時回傳樣式，其餘情況（含形似 JSON 的萬用字元樣式）
 * 一律回傳 `undefined` 交由呼叫端回退，解析失敗不拋錯。
 */
const parseJsonPatternList = (value: string): string[] | undefined =>
{
	if (!value.startsWith("[") && !value.startsWith('"')) return undefined
	try
	{
		const parsed: unknown = JSON.parse(value)
		if (Array.isArray(parsed))
		{
			const items = filterStringItems(parsed)
			/**
			 * 僅接受全為字串的非空陣列：
			 * `[1,2]` 這類形似 JSON 的萬用字元樣式 (Wildcard Pattern) 誤解析後會被清空，
			 * 故不足以構成樣式清單時回退為原樣式。
			 */
			return items.length > 0 && items.length === parsed.length ? items : undefined
		}
		return typeof parsed === "string" ? [parsed] : undefined
	}
	catch
	{
		return undefined
	}
}

/**
 * 將輸入值收斂為樣式清單 (Pattern List)：
 * 字串先嘗試以 JSON 還原、失敗才包成單元素陣列；
 * 陣列過濾非字串項目，其餘形態回傳空陣列。
 */
const normalizePatterns = (value: unknown): string[] =>
{
	if (typeof value === "string") return parseJsonPatternList(value) ?? [value]
	return Array.isArray(value) ? filterStringItems(value) : []
}

/** 取得本次呼叫的輸出格式 (Output Format)；未指定或非清單格式時退回結構化報告 (Report) */
const resolveFormat = (value: unknown): EnumOutputFormat =>
	value === EnumOutputFormat.LIST ? EnumOutputFormat.LIST : EnumOutputFormat.REPORT

/**
 * 將工具輸入 (Tool Input) 收斂為標準化搜尋選項 (Normalized Search Options)：
 * 樣式與排除樣式 (Pattern / Exclude) 還原為字串陣列 (String Array)，
 * 路徑的字面 "undefined" / "null" 與內建 glob 同樣視為未指定並退回目前工作目錄，
 * 其餘欄位依各自的預設語意解析，呼叫端只消費已解析的結果。
 */
const normalizeSearchOptions = (input: IMyGlobInput): INormalizeSearchOptions =>
{
	/** 模型有時會把未傳入的欄位寫成字面 "undefined" / "null"，與內建 glob 同樣視為未指定 */
	const { path, ...rest } = input
	const requestedPath = path === "undefined" || path === "null" ? undefined : path
	return {
		...rest,
		path: requestedPath ?? ".",
		pattern: normalizePatterns(input.pattern),
		exclude: normalizePatterns(input.exclude),
		hidden: input.hidden ?? false,
		follow: input.follow ?? false,
		showDirectories: input.showDirectories ?? false,
		noShowFiles: input.noShowFiles ?? false,
		limit: resolveLimit(input.limit),
		deep: resolveDeep(input.deep),
		format: resolveFormat(input.format),
	}
}

/**
 * 建立 `myglob` 的工具定義 (Tool Definition) 與其權限評估觀察 (Permission Observation)：
 * 觀察記錄由外層的 `evaluate` 鉤子寫入，工具定義的拒絕說明讀取同一份記錄，
 * 回傳掛載物 (Tool Mount) 讓兩者共用狀態而不必跨模組宣告可變全域。
 */
export const createMyGlobTool = (ctx: IOpenCodePluginContext): IMyGlobTool =>
{
	/** 逐次呼叫的權限評估觀察 (Permission Observation)，用來指出 ask 是由哪次評估觸發 */
	const observations = new Map<string, IPermissionObservation>()

	/**
	 * 將權限拒絕轉為指出命中規則的 `Tool.Error`：
	 *
	 * 1. 拒絕錯誤自帶的 `rules` 優先採用，並再以本次資源收斂出真正命中的那一條；
	 * 2. 其餘候選由可見規則集與分層求值 (Layered Evaluation) 還原，
	 *    後者同時給出每個資源的生效值 (Effective Value) 與所屬層；
	 * 3. 規則來源全部不可讀時保留原始拒絕訊息，不讓說明流程覆蓋真實原因。
	 */
	const explainRejection = async (
		error: IOpenCodeToolError,
		observation: IPermissionObservation | undefined,
		action: string,
		resources: readonly string[],
		context: IPermissionContext,
	): Promise<Tool.Error> =>
	{
		const evidence = readEvidence(error)
		/**
		 * 觸發狀態優先採評估回報的 ask / deny，其餘效果與觀察缺席時，
		 * 以回饋（ask 被拒）與命中規則（deny）推定，未預期字串不直接進訊息。
		 */
		const trigger: EnumRejectionTrigger =
			observation?.effect === EnumRejectionTrigger.ASK
				? EnumRejectionTrigger.ASK
				: observation?.effect === EnumRejectionTrigger.DENY
					? EnumRejectionTrigger.DENY
					: evidence.feedback
						? EnumRejectionTrigger.ASK
						: evidence.rules.length > 0
							? EnumRejectionTrigger.DENY
							: EnumRejectionTrigger.UNKNOWN

		/**
		 * 分層求值 (Layered Evaluation) 與可見規則集來自同一批來源，
		 * 因此生效值 (Effective Value) 與其所屬層可直接併入拒絕說明；
		 * 規則收斂仍以拒絕錯誤自帶的規則優先，其次才是本地比對與求值命中。
		 */
		const layers = await readPermissionLayers(
			() => ctx.agent.list(),
			String(context.agent),
			() => ctx.session.get({ sessionID: context.sessionID }),
		)
		const visible = [...(layers.agent ?? []), ...(layers.session ?? [])]
		const evaluation = effectivePermission(layers, action, resources)
		const verdictRules = evaluation.verdicts.flatMap((verdict) => (verdict.rule ? [verdict.rule] : []))

		let rules: readonly IPermissionRule[] = evidence.rules.filter((rule) => ruleMatches(rule, action, resources))
		if (rules.length === 0) rules = visible.filter((rule) => ruleMatches(rule, action, resources))
		if (rules.length === 0) rules = verdictRules
		if (rules.length === 0) rules = evidence.rules

		return new Tool.Error({
			message: formatRejectionMessage({
				trigger,
				action,
				resources,
				rules,
				reason: evidence.reason ?? evidence.message,
				feedback: evidence.feedback,
				effective: evaluation.effect,
			}),
			error: error.error,
			metadata: {
				action,
				resources: [...resources],
				trigger,
				rules: [...rules],
				effective: evaluation.effect,
				verdicts: [...evaluation.verdicts],
			},
		})
	}

	/**
	 * packages/core/src/tool/plugin/glob.ts
	 * packages/core/src/ripgrep.ts
	 * packages/cli/script/ripgrep.ts
	 */
	const definition = typeOpenCodeToolDefinition({
		name: TOOL_NAME_MYGLOB,
		description:
			'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
		options: {
			permission: OPENCODE_GLOB_ACTION,
			codemode: false,
		},
		input: MyGlobInputSchema,
		output: MyGlobOutputSchema,
		execute: async (raw, context) =>
		{
			const options = normalizeSearchOptions(raw as IMyGlobInput)
			const searchPath = options.path
			/**
			 * 樣式與排除樣式 (Pattern / Exclude) 已在標準化階段收斂為字串陣列 (String Array)；
			 * pattern 沒有任何有效樣式時無從搜尋，直接報錯而非靜默回傳空結果。
			 */
			if (options.pattern.length === 0) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.")
			/**
			 * 絕對路徑 (Absolute Path) 只作一個輸入條件 (Input Condition)：
			 * 絕對樣式本身已完整指定搜尋位置，多值陣列與之併用時互相牽制，
			 * 因此限縮為單一字串或僅含一個值的陣列。
			 */
			if (options.pattern.length > 1 && options.pattern.some((pattern) => path.isAbsolute(pattern)))
			{
				throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.")
			}
			const resources = [...options.pattern, searchPath]
			const callID = String(context.id)
			const metadata = {
				root: searchPath,
				path: options.path,
				hidden: options.hidden,
				follow: options.follow,
				limit: options.limit,
			}

			/**
			 * 執行一次權限評估 (Permission Assert)：
			 * 未通過時改以指出命中規則的 `Tool.Error` 回報，
			 * 讓模型能據此縮小搜尋範圍而不是盲目重試。
			 */
			const authorize = async (action: string, actionResources: readonly string[], save?: readonly string[]) =>
			{
				observations.delete(callID)
				try
				{
					await ctx.permission.assert({
						sessionID: context.sessionID,
						agent: context.agent,
						source: { type: "tool", messageID: context.messageID, id: context.id },
						action,
						resources: [...actionResources],
						...(save ? { save: [...save] } : {}),
						metadata,
					})
				}
				catch (error)
				{
					/** 純拒絕 (Plain Rejection) 以 defect 傳遞並結束 step，必須原樣上拋 */
					if (!isToolError(error)) throw error
					throw await explainRejection(error, observations.get(callID), action, actionResources, context)
				}
			}

			const root = path.resolve(ctx.location.directory, searchPath)
			/**
			 * 區分路徑狀態 (Path State) 與無結果 (No Result)：
			 * 不存在、存在但非目錄各自拋出獨立訊息，
			 * 讓模型能辨識是路徑錯誤還是樣式無符合項目，而不會導向同一則錯誤。
			 */
			const stats = await stat(root).catch(() => undefined as null)
			if (!stats) throw new Error(`Search path does not exist: ${searchPath}`)
			if (!stats.isDirectory()) throw new Error(`Search path is not a directory: ${searchPath}`)

			/**
			 * 搜尋目標落在忽略區域 (Ignored Region) 時直接拋錯：
			 * 回傳 0 筆無法區分「無符合項目」與「目錄被忽略」，
			 * 明確錯誤讓呼叫端改用 hidden 或改搜其他路徑。
			 */
			const assertSearchable = (target: string, label: string): void =>
			{
				const reason = ignoreReasonOf(ctx.location.directory, root, target, options.hidden, options.exclude)
				if (reason)
				{
					throw new Error(`Search path is ignored: ${label} (${IGNORE_REASON_DETAIL[reason]})`)
				}
			}
			assertSearchable(root, searchPath)
			/**
			 * 樣式的靜態目錄前綴 (Static Directory Prefix) 同樣視為搜尋目標：
			 * 樣式直接指向被忽略的目錄時，比對階段只會靜默回 0 筆，先於此攔截。
			 */
			for (const pattern of options.pattern)
			{
				const prefix = literalDirectoryPrefix(pattern)
				if (!prefix) continue
				const label = path.isAbsolute(prefix)
					? prefix
					: searchPath === "." ? prefix : `${searchPath}/${prefix}`
				assertSearchable(path.resolve(root, prefix), label)
			}

			/**
			 * 兩道閘門與內建 glob 同序：
			 * 先確認根目錄可搜尋，再依需要授權外部目錄，
			 * 最後才以 `glob` 動作評估 pattern 與路徑。
			 */
			if (isOutsideLocation(root, ctx.location.directory))
			{
				await authorize(OPENCODE_EXTERNAL_DIRECTORY_ACTION, [root.split(path.sep).join("/")])
			}
			await authorize(OPENCODE_GLOB_ACTION, resources, ["*"])

			/**
			 * 逐項消費非同步生成器 (Async Generator) 收集符合路徑，
			 * 達到上限即停止推進並標記截斷 (Truncated)，使串流不必展開整個目錄樹；
			 * 樣式無效時由 `fast-glob` 拋錯並轉為與內建 glob 一致的可修正訊息，使模型能修正 pattern 後重試。
			 */
			const found: string[] = []
			let truncated = false
			for await (const absolute of search(root, options as ISearchOptions))
			{
				/** 已收滿上限：再取得一項即代表尚有符合項目，停止消費以保留串流的提前結束效益 */
				if (found.length >= options.limit)
				{
					truncated = true
					break
				}
				found.push(absolute.path)
			}
			const sorted = found.sort()
			return {
				output: sorted.map((absolute) => ({
					path: toPosixRelative(ctx.location.directory, absolute),
				})),
				content: formatSearchContent({ root, paths: sorted, truncated, format: options.format }),
				metadata: { count: sorted.length, truncated },
			}
		},
	})

	return { definition, observations }
}
