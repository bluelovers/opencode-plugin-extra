/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { Agent } from "@opencode/plugin"
import type { Session } from "@opencode/schema/session"
import { Tool } from "@opencode/schema/tool"
import { Schema } from "effect"
import { Entry, globStream, Options as IFastGlobOptions } from "fast-glob"
import { stat } from "node:fs/promises"
import path from "node:path"
import picomatch from "picomatch"
import {
	asRecordEnsure,
	effectivePermission,
	normalizePermissionRules,
	readPermissionLayers,
} from "../effective-value/effective-value.js"
import type { IPermissionRule } from "../effective-value/effective-value.js"
import {
	EnumOutputFormat,
	EnumRejectionTrigger,
	formatRejectionMessage,
	formatSearchContent,
	toPosixRelative,
} from "../output-format.js"
import type { IRejectionMessageInput } from "../output-format.js"
import {
	DEFAULT_SEARCH_LIMIT,
	OPENCODE_EXTERNAL_DIRECTORY_ACTION,
	OPENCODE_GLOB_ACTION,
} from "../types/opencode-const.js"
import { TOOL_NAME_MYGLOB } from "../types/plugin-const.js"
import { typeOpenCodeToolDefinition, type IOpenCodePluginContext, type IOpenCodeToolDefinition, type IOpenCodeToolError } from "../types/opencode.js"
import { ISchemaToType } from '@/types/schema.js'
import { ITSRefineOverrideTypeWithSameKeyOnly, ITSRequiredWith } from 'ts-type'

/**
 * `myglob` 的輸入結構 (Input Schema)：
 * 未包進 `Schema.optional` 的欄位即為必填，其餘欄位缺席時依各自的預設語意搜尋。
 * 描述 (Description) 以 `annotate` 掛在欄位自身的 schema 上，供工具層轉為欄位說明。
 */
const MyGlobInputSchema = Schema.Struct({
	pattern: Schema.Union([
		Schema.String.annotate({ description: "Glob pattern to match files against" }),
		Schema.Array(Schema.String).annotate({
			description: "Glob patterns to match files against; a path matching any pattern is matched.",
		}),
	]),
	exclude: Schema.optional(
		Schema.Union([
			Schema.String.annotate({ description: "Glob pattern to exclude from the results" }),
			Schema.Array(Schema.String).annotate({
				description: "Glob patterns to exclude from the results; a path matching any pattern is excluded.",
			}),
		]),
	),
	path: Schema.optional(
		Schema.String.annotate({ description: "Directory to search. Defaults to the current working directory." }),
	),
	hidden: Schema.optional(
		Schema.Boolean.annotate({ description: "Include hidden files and directories (default: false)." }),
	),
	follow: Schema.optional(
		Schema.Boolean.annotate({ description: "Follow symbolic links (default: false)." }),
	),
	showDirectories: Schema.optional(
		Schema.Boolean.annotate({ description: "Include directories in the results (default: false)." }),
	),
	noShowFiles: Schema.optional(
		Schema.Boolean.annotate({ description: "Exclude files from the results (default: false)." }),
	),
	limit: Schema.optional(
		Schema.Number.annotate({
			description: `Maximum number of matching files to return (default: ${DEFAULT_SEARCH_LIMIT})`,
		}),
	),
	deep: Schema.optional(
		Schema.Number.annotate({
			description:
				"Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited).",
		}),
	),
	format: Schema.optional(
		Schema.Literals([EnumOutputFormat.REPORT, EnumOutputFormat.LIST]).annotate({
			description:
				`Result text format: "${EnumOutputFormat.REPORT}" (search directory, separator, relative paths, total; default) or "${EnumOutputFormat.LIST}" (absolute paths, one per line).`,
		}),
	),
})

/** `myglob` 的輸出結構 (Output Schema)：以相對 Location 的正斜路徑回傳符合項目 */
const MyGlobOutputSchema = Schema.Array(Schema.Struct({ path: Schema.String }))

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

/** `myglob` 工具輸入 (Tool Input) */
interface IMyGlobInput extends ISchemaToType<typeof MyGlobInputSchema>
{
	/** 要比對的 glob 樣式 (Glob Pattern)；字串或樣式陣列，命中任一項即納入 */
	readonly pattern: string | readonly string[]
	/** 要排除的樣式 (Exclude Pattern)；字串或樣式陣列，命中任一項即不回傳 */
	readonly exclude?: string | readonly string[]
	/** 搜尋起始目錄；未指定時使用目前工作目錄 */
	readonly path?: string
	/** 是否納入點開頭 (Dotfile) 項目；預設不納入 */
	readonly hidden?: boolean
	/** 是否追隨符號連結 (Symbolic Link)；預設不追隨 */
	readonly follow?: boolean
	/** 是否連同目錄 (Directory) 一併回傳；預設僅回傳檔案 */
	readonly showDirectories?: boolean
	/** 是否略過檔案 (File) 不予回傳；預設回傳檔案 */
	readonly noShowFiles?: boolean
	/** 回傳上限；無效值退回預設值 */
	readonly limit?: number
	/** 目錄深度 (Depth) 上限；無效值不設限，交由 fast-glob 採用預設語意 */
	readonly deep?: number
	/** 回傳文字的輸出格式 (Output Format)；未指定時使用結構化報告 (Report) */
	readonly format?: EnumOutputFormat
}

/**
 * 拒絕命中資訊 (Rejection Evidence)：供拒絕訊息標示命中的規則與判定結果。
 * `rules` / `reason` / `feedback` 與拒絕訊息輸入同源，欄位宣告交由 `IRejectionMessageInput` 承接。
 */
interface IRejectionEvidence extends Pick<IRejectionMessageInput, "rules" | "reason" | "feedback">
{
	/** 最外層拒絕訊息 (Message)；`reason` 缺席時作為拒絕原因的備位來源 */
	readonly message?: string
}

/** 權限評估觀察 (Permission Observation)：記錄某次呼叫的評估效果，用以指出 ask 由哪次評估觸發 */
export interface IPermissionObservation
{
	/** 評估效果 (Effect)：權限系統回報的原始值 */
	readonly effect: string
}

/** 權限脈絡 (Permission Context)：一次拒絕說明所屬的 session 與 agent */
interface IPermissionContext
{
	readonly sessionID: Session.ID
	readonly agent: Agent.ID
}

type INormalizeSearchOptions = ITSRefineOverrideTypeWithSameKeyOnly<IMyGlobInput, {
	pattern: readonly string[]
	exclude: readonly string[]
}>

/** `search` 的搜尋選項 (Search Options)：樣式、過濾與深度收斂為單一具名結構，避免參數列持續增長 */
interface ISearchOptions extends ITSRequiredWith<INormalizeSearchOptions, "pattern" | "exclude" | "hidden" | "follow" | "showDirectories" | "noShowFiles" | "deep">
{

}

/** `myglob` 工具掛載物 (Tool Mount)：工具定義與其權限評估觀察共用同一份狀態 */
export interface IMyGlobTool
{
	/** `myglob` 工具定義 (Tool Definition)；交由 `editor.add` 掛載 */
	readonly definition: IOpenCodeToolDefinition
	/** 逐次呼叫的權限評估觀察 (Permission Observation)，由 `evaluate` 鉤子寫入 */
	readonly observations: Map<string, IPermissionObservation>
}

/** 只有 `Tool.Error` 可改寫為帶規則說明的拒絕；純拒絕 (Plain Rejection) 必須原樣上拋以結束 step */
const isToolError = (value: unknown): value is IOpenCodeToolError => asRecordEnsure<IOpenCodeToolError>(value)["_tag"] === "Tool.Error"

/**
 * 從 `permission.assert` 拒絕時拋出的 `Tool.Error` 提取命中資訊：
 * deny 的 `BlockedError` 會把 `rules` 與 `reason` 掛在 `Tool.Error.error`，
 * ask 被拒絕且附回饋時則是 `CorrectedError.feedback`，由 host 複製到最外層訊息。
 */
const readEvidence = (error: IOpenCodeToolError): IRejectionEvidence =>
{
	const detail = asRecordEnsure<IRejectionEvidence>(error.error)
	/** host 可能把規則直接掛在最外層訊息，`IOpenCodeToolError` 未宣告此欄位，須防禦性取值 */
	const outerRules = asRecordEnsure<{ readonly rules?: unknown }>(error)["rules"]
	return {
		rules: normalizePermissionRules(detail["rules"] ?? outerRules),
		reason: typeof detail["reason"] === "string" ? detail["reason"] : undefined,
		message: error.message,
		feedback: typeof detail["feedback"] === "string" ? detail["feedback"] : undefined,
	} as IRejectionEvidence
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
			markDirectories: true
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
 * 取得通過檢定的整數選項值 (Integer Option)：
 * 非有限數字 (Finite Number) 或未通過呼叫端的邊界檢定時回傳 `undefined`；
 * 邊界規則與備位值 (Fallback) 屬各選項自身的決策，留在呼叫端表達。
 */
const resolveIntegerOption = (value: unknown, isValid: (value: number) => boolean): number | undefined =>
	typeof value === "number" && Number.isFinite(value) && isValid(value) ? Math.floor(value) : undefined

/** 取得本次呼叫可用的回傳上限，無效值退回內建 glob 的預設值 */
const resolveLimit = (value: unknown): number =>
	resolveIntegerOption(value, (limit) => limit > 0) ?? DEFAULT_SEARCH_LIMIT

/** 過濾出陣列中的字串項目 (String Item)，非字串項目一律捨棄 */
const filterStringItems = (value: readonly unknown[]): string[] =>
	value.filter((item): item is string => typeof item === "string")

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
	} catch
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

/** 取得本次呼叫的目錄深度 (Depth) 上限；無效值不設限，交由 fast-glob 依預設語意搜尋 */
const resolveDeep = (value: unknown): number | undefined =>
	resolveIntegerOption(value, (deep) => deep >= 0)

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
				} catch (error)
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
