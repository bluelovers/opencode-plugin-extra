/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { Agent, Plugin } from "@opencode/plugin"
import type { Session } from "@opencode/schema/session"
import { Tool } from "@opencode/schema/tool"
import { Schema } from "effect"
import { Entry, globStream } from "fast-glob"
import { stat } from "node:fs/promises"
import path from "node:path"
import picomatch from "picomatch"
import {
	asRecord,
	effectivePermission,
	formatPermissionVerdict,
	normalizePermissionRules,
	readPermissionLayers,
} from "./lib/effective-value/effective-value.js"
import type { IPermissionRule } from "./lib/effective-value/effective-value.js"

/** 權限動作 (Permission Action)：沿用內建 glob 的 action，使規則集完全共用 */
const GLOB_ACTION = "glob"

/** 外部目錄授權動作 (External Directory Action)：攔阻搜尋根目錄落在 Location 之外的請求 */
const EXTERNAL_DIRECTORY_ACTION = "external_directory"

/** 與內建 glob 一致的預設回傳上限 (Search Limit) */
const DEFAULT_SEARCH_LIMIT = 100

/** `myglob` 的輸出結構 (Output Schema)：以相對 Location 的正斜路徑回傳符合項目 */
const MyGlobOutputSchema = Schema.Array(Schema.Struct({ path: Schema.String }))

/**
 * 拒絕觸發狀態 (Rejection Trigger)：
 * 指出 `permission.assert` 的拒絕由哪種權限評估效果 (Permission Effect) 觸發。
 *
 * `ASK` / `DENY` 沿用權限系統的效果詞彙；`UNKNOWN` 用於評估觀察缺席時的回報。
 */
enum EnumRejectionTrigger
{
	/** 使用者在 ask 提示上拒絕 */
	ASK = "ask",
	/** deny 規則直接命中 */
	DENY = "deny",
	/** 無可對照的評估觀察 (Permission Observation) */
	UNKNOWN = "unknown",
}

/**
 * 輸出格式 (Output Format)：控制回傳文字 (Content) 的排列方式。
 *
 * `REPORT` 為結構化報告 (Structured Report)，附搜尋目錄、分隔線與總數；
 * `LIST` 為純路徑清單 (Plain Path List)，絕對路徑逐行排列，便於機器直接解析。
 */
enum EnumOutputFormat
{
	/** 結構化報告 (Structured Report) */
	REPORT = "report",
	/** 純路徑清單 (Plain Path List) */
	LIST = "list",
}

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
interface IMyGlobInput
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
	/** 回傳上限；無效值退回預設值 */
	readonly limit?: number
	/** 目錄深度 (Depth) 上限；無效值不設限，交由 fast-glob 採用預設語意 */
	readonly deep?: number
	/** 回傳文字的輸出格式 (Output Format)；未指定時使用結構化報告 (Report) */
	readonly format?: EnumOutputFormat
}

/** 拒絕命中資訊 (Rejection Evidence)：供拒絕訊息標示命中的規則與判定結果 */
interface IRejectionEvidence
{
	/** 拒絕錯誤自帶的規則 (Rule) */
	readonly rules: readonly IPermissionRule[]
	/** 拒絕原因 (Reason)；deny 的 `BlockedError` 提供 */
	readonly reason?: string
	/** 最外層拒絕訊息 (Message) */
	readonly message?: string
	/** 使用者在 ask 提示上手動輸入的拒絕訊息 (Feedback) */
	readonly feedback?: string
}

/** 權限評估觀察 (Permission Observation)：記錄某次呼叫的評估效果，用以指出 ask 由哪次評估觸發 */
interface IPermissionObservation
{
	/** 評估效果 (Effect)：權限系統回報的原始值 */
	readonly effect: string
	/** 評估訊息 (Evaluation Message) */
	readonly message?: string
}

/** 權限脈絡 (Permission Context)：一次拒絕說明所屬的 session 與 agent */
interface IPermissionContext
{
	readonly sessionID: Session.ID
	readonly agent: Agent.ID
}

/** `search` 的搜尋選項 (Search Options)：樣式、過濾與深度收斂為單一具名結構，避免參數列持續增長 */
interface ISearchOptions
{
	/** 要比對的樣式 (Pattern)；輸入已收斂為字串陣列 */
	readonly patterns: string[]
	/** 要排除的樣式 (Exclude Pattern) */
	readonly excludes: readonly string[]
	/** 是否納入點開頭 (Dotfile) 項目 */
	readonly hidden: boolean
	/** 是否追隨符號連結 (Symbolic Link) */
	readonly follow: boolean
	/** 目錄深度 (Depth) 上限；未指定表示不設限 */
	readonly deep: number | undefined
}

/** 只有 `Tool.Error` 可改寫為帶規則說明的拒絕；純拒絕 (Plain Rejection) 必須原樣上拋以結束 step */
const isToolError = (value: unknown): value is Tool.Error => asRecord(value)["_tag"] === "Tool.Error"

/**
 * 從 `permission.assert` 拒絕時拋出的 `Tool.Error` 提取命中資訊：
 * deny 的 `BlockedError` 會把 `rules` 與 `reason` 掛在 `Tool.Error.error`，
 * ask 被拒絕且附回饋時則是 `CorrectedError.feedback`，由 host 複製到最外層訊息。
 */
const readEvidence = (error: Tool.Error): IRejectionEvidence =>
{
	const outer = asRecord(error)
	const detail = asRecord(outer["error"])
	return {
		rules: normalizePermissionRules(detail["rules"] ?? outer["rules"]),
		reason: typeof detail["reason"] === "string" ? detail["reason"] : undefined,
		message: typeof outer["message"] === "string" ? outer["message"] : undefined,
		feedback: typeof detail["feedback"] === "string" ? detail["feedback"] : undefined,
	}
}

/**
 * 判斷規則是否命中本次請求；
 * 萬用字元樣式 (Wildcard Pattern) 交由 `picomatch` 比對，與搜尋樣式共用同一套比對語意：
 * `dot` 使樣式可命中點開頭路徑段，`nonegate` 將前置 `!` 視為字面 (Literal) 而非否定 (Negate)，
 * 讓規則資源一律按完整路徑 (Full Path) 比對。
 * 僅用於產出拒絕說明，真正的授權判定始終交由 `permission.assert`。
 */
const ruleMatches = (rule: IPermissionRule, action: string, resources: readonly string[]): boolean =>
{
	if (rule.action !== action && rule.action !== "*") return false
	const matcher = picomatch(rule.resource, { dot: true, nonegate: true })
	return resources.some((resource) => matcher(resource))
}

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
	const { patterns, excludes, hidden, follow, deep } = options
	try
	{
		const stream = globStream(patterns, {
			cwd: root,
			absolute: true,
			...(deep === undefined ? {} : { deep }),
			dot: hidden,
			onlyFiles: true,
			followSymbolicLinks: follow,
			suppressErrors: true,
			objectMode: true,
			ignore: [
				...(hidden
					? ["**/.git/**"]
					: ["**/.git/**", "**/.*"]),
				...excludes,
			],
			unique: true,
		})
		/**
		 * fast-glob 的型別未依 `objectMode` 收窄項目型別（仍標為 `string | Buffer`），
		 * 物件模式 (Object Mode) 實際吐出的是帶 `path` 的 `Entry`，故以結構型別轉型後取路徑。
		 */
		for await (const entry of stream as unknown as AsyncIterable<Entry>) yield entry
	} catch (error)
	{
		throw new Error(`Invalid glob in pattern ${patterns.join(", ")}: ${String(error)}`)
	}
}

/**
 * 將路徑轉為相對 base 的正斜線形式 (Posix Relative Path)：
 * 樣式比對與輸出共用同一套路徑正規化，避免平台分隔符差異各自處理。
 */
const toPosixRelative = (base: string, target: string): string =>
	path.relative(base, target).split(path.sep).join("/")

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
			const tester = picomatch(pattern, { dot: true, nonegate: true })
			return tester(relative) || tester(`${relative}/**`)
		})
		if (excluded) return EnumIgnoreReason.EXCLUDE
	}
	return undefined
}

/** 取得本次呼叫可用的回傳上限，無效值退回內建 glob 的預設值 */
const resolveLimit = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_SEARCH_LIMIT

/**
 * 將輸入值收斂為樣式清單 (Pattern List)：
 * 字串包成單元素陣列，陣列過濾非字串項目，其餘形態回傳空陣列。
 */
const normalizePatterns = (value: unknown): string[] =>
	typeof value === "string"
		? [value]
		: Array.isArray(value)
			? value.filter((item): item is string => typeof item === "string")
			: []

/** 取得本次呼叫的輸出格式 (Output Format)；未指定或非清單格式時退回結構化報告 (Report) */
const resolveFormat = (value: unknown): EnumOutputFormat =>
	value === EnumOutputFormat.LIST ? EnumOutputFormat.LIST : EnumOutputFormat.REPORT

/** 取得本次呼叫的目錄深度 (Depth) 上限；無效值不設限，交由 fast-glob 依預設語意搜尋 */
const resolveDeep = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined

export default Plugin.define({
	id: "myglob",
	async setup(ctx)
	{
		/** 逐次呼叫的權限評估觀察 (Permission Observation)，用來指出 ask 是由哪次評估觸發 */
		const observations = new Map<string, IPermissionObservation>()

		const evaluate = await ctx.permission.hook("evaluate", (event) =>
		{
			if (event.action !== GLOB_ACTION && event.action !== EXTERNAL_DIRECTORY_ACTION) return
			if (!event.source || event.source.type !== "tool") return
			observations.set(String(event.source.id), { effect: event.effect, message: event.message })
		})

		/**
		 * 將權限拒絕轉為指出命中規則的 `Tool.Error`：
		 *
		 * 1. 拒絕錯誤自帶的 `rules` 優先採用，並再以本次資源收斂出真正命中的那一條；
		 * 2. 其餘候選由可見規則集與分層求值 (Layered Evaluation) 還原，
		 *    後者同時給出每個資源的生效值 (Effective Value) 與所屬層；
		 * 3. 規則來源全部不可讀時保留原始拒絕訊息，不讓說明流程覆蓋真實原因。
		 */
		const explainRejection = async (
			error: Tool.Error,
			observation: IPermissionObservation | undefined,
			action: string,
			resources: readonly string[],
			context: IPermissionContext,
		): Promise<Tool.Error> =>
		{
			const evidence = readEvidence(error)
			/** 回饋只可能來自 ask 被拒絕，可據此在評估觀察缺席時仍正確標示 trigger */
			const trigger =
				observation?.effect ??
				(evidence.feedback
					? EnumRejectionTrigger.ASK
					: evidence.rules.length > 0
						? EnumRejectionTrigger.DENY
						: EnumRejectionTrigger.UNKNOWN)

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

			const headline =
				trigger === EnumRejectionTrigger.ASK
					? "myglob did not run: the permission prompt was rejected."
					: trigger === EnumRejectionTrigger.DENY
						? `myglob was blocked by a permission deny rule for action "${action}".`
						: `myglob did not run: permission did not allow action "${action}".`

			const lines = [
				headline,
				`action: ${action}`,
				`resources: ${JSON.stringify(resources)}`,
				`trigger: ${trigger}`,
			]
			if (rules.length > 0)
			{
				lines.push(`rule: ${JSON.stringify(rules)}`)
			} else
			{
				lines.push(
					"note: no matching rule is visible to this plugin; the decision may come from a session-scoped or saved rule.",
				)
			}

			lines.push(`effective: ${evaluation.effect}`)
			for (const verdict of evaluation.verdicts) lines.push(`verdict: ${formatPermissionVerdict(verdict)}`)

			const reason = evidence.reason ?? (trigger === EnumRejectionTrigger.DENY ? evidence.message : undefined)
			if (reason) lines.push(`reason: ${reason}`)
			if (observation?.message) lines.push(`evaluation: ${observation.message}`)
			/** 拒絕原因與使用者回饋同時保留：前者回答「哪條規則擋下」，後者回答「使用者要怎麼改」 */
			if (evidence.feedback) lines.push(`feedback: ${evidence.feedback}`)

			return new Tool.Error({
				message: lines.join("\n"),
				error: asRecord(error)["error"],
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

		const tool = await ctx.tool.transform((editor) =>
		{
			/**
			 * packages/core/src/tool/plugin/glob.ts
			 * packages/core/src/ripgrep.ts
			 * packages/cli/script/ripgrep.ts
			 */
			editor.add({
				name: "myglob",
				description:
					'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
				options: {
					permission: GLOB_ACTION,
					codemode: false,
				},
				input: {
					type: "object",
					properties: {
						pattern: {
							anyOf: [
								{ type: "string", description: "Glob pattern to match files against" },
								{
									type: "array",
									items: { type: "string" },
									description: "Glob patterns to match files against; a path matching any pattern is matched.",
								},
							],
						},
						exclude: {
							anyOf: [
								{ type: "string", description: "Glob pattern to exclude from the results" },
								{
									type: "array",
									items: { type: "string" },
									description: "Glob patterns to exclude from the results; a path matching any pattern is excluded.",
								},
							],
						},
						path: {
							type: "string",
							description: "Directory to search. Defaults to the current working directory.",
						},
						hidden: { type: "boolean", description: "Include hidden files and directories (default: false)." },
						follow: { type: "boolean", description: "Follow symbolic links (default: false)." },
						limit: {
							type: "number",
							description: `Maximum number of matching files to return (default: ${DEFAULT_SEARCH_LIMIT})`,
						},
						deep: {
							type: "number",
							description:
								"Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited).",
						},
						format: {
							type: "string",
							enum: [EnumOutputFormat.REPORT, EnumOutputFormat.LIST],
							description:
								`Result text format: "${EnumOutputFormat.REPORT}" (search directory, separator, relative paths, total; default) or "${EnumOutputFormat.LIST}" (absolute paths, one per line).`,
						},
					},
					required: ["pattern"],
					additionalProperties: false,
				},
				output: MyGlobOutputSchema,
				execute: async (raw, context) =>
				{
					const input = raw as IMyGlobInput
					/** 模型有時會把未傳入的欄位寫成字面 "undefined" / "null"，與內建 glob 同樣視為未指定 */
					const requestedPath = input.path === "undefined" || input.path === "null" ? undefined : input.path
					/** 未指定路徑時與內建 glob 一致，退回目前工作目錄 */
					const searchPath = requestedPath ?? "."
					const hidden = input.hidden ?? false
					const follow = input.follow ?? false
					const limit = resolveLimit(input.limit)
					const deep = resolveDeep(input.deep)
					const format = resolveFormat(input.format)
					/**
					 * 樣式與排除樣式 (Pattern / Exclude) 都收斂為字串陣列 (String Array)；
					 * pattern 沒有任何有效樣式時無從搜尋，直接報錯而非靜默回傳空結果。
					 */
					const patterns = normalizePatterns(input.pattern)
					const excludes = normalizePatterns(input.exclude)
					if (patterns.length === 0) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.")
					/**
					 * 絕對路徑 (Absolute Path) 只作一個輸入條件 (Input Condition)：
					 * 絕對樣式本身已完整指定搜尋位置，多值陣列與之併用時互相牽制，
					 * 因此限縮為單一字串或僅含一個值的陣列。
					 */
					if (patterns.length > 1 && patterns.some((pattern) => path.isAbsolute(pattern)))
					{
						throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.")
					}
					const resources = [...patterns, searchPath]
					const callID = String(context.id)
					const metadata = {
						root: searchPath,
						path: requestedPath,
						hidden,
						follow,
						limit,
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
					const stats = await stat(root).catch(() => undefined)
					if (!stats) throw new Error(`Search path does not exist: ${searchPath}`)
					if (!stats.isDirectory()) throw new Error(`Search path is not a directory: ${searchPath}`)

					/**
					 * 搜尋目標落在忽略區域 (Ignored Region) 時直接拋錯：
					 * 回傳 0 筆無法區分「無符合項目」與「目錄被忽略」，
					 * 明確錯誤讓呼叫端改用 hidden 或改搜其他路徑。
					 */
					const assertSearchable = (target: string, label: string): void =>
					{
						const reason = ignoreReasonOf(ctx.location.directory, root, target, hidden, excludes)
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
					for (const pattern of patterns)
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
						await authorize(EXTERNAL_DIRECTORY_ACTION, [root.split(path.sep).join("/")])
					}
					await authorize(GLOB_ACTION, resources, ["*"])

					/**
					 * 逐項消費非同步生成器 (Async Generator) 收集符合路徑，
					 * 達到上限即停止推進並標記截斷 (Truncated)，使串流不必展開整個目錄樹；
					 * 樣式無效時由 `fast-glob` 拋錯並轉為與內建 glob 一致的可修正訊息，使模型能修正 pattern 後重試。
					 */
					const found: string[] = []
					let truncated = false
					for await (const absolute of search(root, { patterns, excludes, hidden, follow, deep }))
					{
						/** 已收滿上限：再取得一項即代表尚有符合項目，停止消費以保留串流的提前結束效益 */
						if (found.length >= limit)
						{
							truncated = true
							break
						}
						found.push(absolute.path)
					}
					const sorted = found.sort()
					/**
					 * 內容 (Content) 排列依輸出格式 (Output Format) 分流：
					 * `report` 為搜尋目錄 (Cwd)、分隔線與相對 Cwd 的正斜線路徑 (Posix Relative Path)，
					 * 總檔案數 (Total) 僅在未截斷時以括號 (Parentheses) 包覆附加，標示其不屬路徑清單；
					 * `list` 為絕對路徑 (Absolute Path) 逐行排列且不附加總數，維持清單可直接解析。
					 * 截斷 (Truncated) 訊息兩格式皆保留，讓呼叫端得知結果不完整；
					 * 無符合項目時兩格式皆顯示 `No files found`，與內建 glob 的零結果訊息一致。
					 */
					const relative = sorted.map((absolute) => toPosixRelative(root, absolute))
					const lines: string[] =
						format === EnumOutputFormat.LIST
							? sorted.map((absolute) => absolute.split(path.sep).join("/"))
							: [
								root.split(path.sep).join("/"),
								'---',
								...relative,
							]
					if (truncated)
					{
						lines.push(
							"",
							`(Results are truncated: showing first ${relative.length} results. Consider using a more specific path or pattern.)`,
						)
					} else if (relative.length === 0)
					{
						lines.push("No files found")
					} else if (format !== EnumOutputFormat.LIST)
					{
						lines.push(`(total: ${relative.length} files)`)
					}

					return {
						output: sorted.map((absolute) => ({
							path: toPosixRelative(ctx.location.directory, absolute),
						})),
						content: lines.join("\n"),
						metadata: { count: sorted.length, truncated },
					}
				},
			})
		})

		return async () =>
		{
			await tool.dispose()
			await evaluate.dispose()
		}
	},
})
