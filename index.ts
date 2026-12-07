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
import { readdir, stat } from "node:fs/promises"
import path from "node:path"
import {
	effectivePermission,
	normalizePermissionRules,
} from "./lib/effective-value/effective-value.js"
import type {
	IPermissionLayers,
	IPermissionRule,
	IPermissionVerdict,
} from "./lib/effective-value/effective-value.js"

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

/** `myglob` 工具輸入 (Tool Input) */
interface IMyGlobInput
{
	/** 要比對的 glob 樣式 (Glob Pattern) */
	readonly pattern: string
	/** 搜尋起始目錄；未指定時使用目前工作目錄 */
	readonly path?: string
	/** 是否納入點開頭 (Dotfile) 項目；預設不納入 */
	readonly hidden?: boolean
	/** 回傳上限；無效值退回預設值 */
	readonly limit?: number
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

/** 樣式編譯選項 (Pattern Compile Options) */
interface IPatternCompileOptions
{
	/** 是否解析字元類別 `[...]`；萬用字元樣式 (Wildcard Pattern) 不支援，僅 glob 樣式啟用 */
	readonly characterClass?: boolean
}

/** 走訪結果 (Walk Result) */
interface IWalkResult
{
	/** 符合樣式的絕對路徑 (Absolute Path) */
	readonly found: readonly string[]
	/** 是否因達回傳上限而截斷 (Truncated) */
	readonly truncated: boolean
}

/** 權限脈絡 (Permission Context)：一次拒絕說明所屬的 session 與 agent */
interface IPermissionContext
{
	readonly sessionID: Session.ID
	readonly agent: Agent.ID
}

/** 將未知值收斂為物件，供拒絕訊息的防禦性取值使用 */
const asRecord = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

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
 * 將樣式編譯為錨定正規表示式 (Anchored RegExp)：
 * `**` 跨越路徑分隔符 (Path Separator)、`*` 只比對單一路徑段、`?` 比對單一字元，
 * 其餘字元一律轉義；字元類別 `[...]` 是否解析由 `characterClass` 決定，
 * 使權限萬用字元樣式與 glob 樣式共用同一套比對規則。
 */
const compilePatternToRegExp = (pattern: string, options?: IPatternCompileOptions): RegExp =>
{
	let source = ""
	let index = 0
	while (index < pattern.length)
	{
		const char = pattern.charAt(index)

		if (char === "*" && pattern.charAt(index + 1) === "*")
		{
			source += ".*"
			index += 2
			continue
		}
		if (char === "*")
		{
			source += "[^/]*"
			index += 1
			continue
		}
		if (char === "?")
		{
			source += "[^/]"
			index += 1
			continue
		}
		if (options?.characterClass && char === "[")
		{
			const close = pattern.indexOf("]", index + 1)
			/** 未閉合的字元類別屬無效樣式，拋出後由 `compileGlob` 轉為可修正的拒絕訊息 */
			if (close === -1) throw new Error(`unterminated class in ${pattern}`)
			let group = pattern.slice(index + 1, close)
			if (group.startsWith("!")) group = `^${group.slice(1)}`
			source += `[${group}]`
			index = close + 1
			continue
		}

		source += char.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")
		index += 1
	}
	return new RegExp(`^${source}$`)
}

/**
 * 判斷規則是否命中本次請求；
 * 僅用於產出拒絕說明，真正的授權判定始終交由 `permission.assert`。
 */
const ruleMatches = (rule: IPermissionRule, action: string, resources: readonly string[]): boolean =>
{
	if (rule.action !== action && rule.action !== "*") return false
	const matcher = compilePatternToRegExp(rule.resource)
	return resources.some((resource) => matcher.test(resource))
}

/** 將單一資源的求值結果排成一行，標出所屬層 (Layer) 與命中規則 (Matched Rule) */
const formatVerdict = (verdict: IPermissionVerdict): string =>
	`${verdict.resource} -> ${verdict.effect} (${verdict.layer ?? "default"})` +
	(verdict.rule ? ` ${JSON.stringify(verdict.rule)}` : "")

/**
 * 展開大括號樣式 (Brace Expansion) 為多個樣式；
 * 括號不成對時視為無效樣式，避免模型把無效 pattern 誤判為「無符合檔案」。
 */
const expandBraces = (pattern: string): string[] =>
{
	const start = pattern.indexOf("{")
	if (start === -1) return [pattern]

	let depth = 0
	let end = -1
	for (let index = start; index < pattern.length; index++)
	{
		const char = pattern.charAt(index)
		if (char === "{") depth += 1
		if (char === "}")
		{
			depth -= 1
			if (depth === 0)
			{
				end = index
				break
			}
		}
	}
	if (end === -1) throw new Error(`unbalanced brace in ${pattern}`)

	const prefix = pattern.slice(0, start)
	const suffix = pattern.slice(end + 1)
	const body = pattern.slice(start + 1, end)

	const alternatives: string[] = []
	let group = 0
	let current = ""
	for (const char of body)
	{
		if (char === "{") group += 1
		if (char === "}") group -= 1
		if (char === "," && group === 0)
		{
			alternatives.push(current)
			current = ""
			continue
		}
		current += char
	}
	alternatives.push(current)

	return alternatives.flatMap((alternative) => expandBraces(prefix + alternative + suffix))
}

/**
 * 編譯樣式集 (Pattern Set)；
 * 無法解析時以與內建 glob 相同的訊息拒絕，使模型能修正 pattern 後重試。
 */
const compileGlob = (pattern: string): readonly RegExp[] =>
{
	try
	{
		return expandBraces(pattern).map((expanded) => compilePatternToRegExp(expanded, { characterClass: true }))
	} catch (error)
	{
		throw new Error(`Invalid glob in pattern ${pattern}: ${String(error)}`)
	}
}

/**
 * 以深度優先 (Depth-First) 走訪目錄並收集符合樣式的絕對路徑：
 * `hidden` 為 false 時略過點開頭 (Dotfile) 項目，
 * 無權讀取的子目錄僅略過該分支，不中斷整次搜尋。
 */
const walk = async (
	root: string,
	matchers: readonly RegExp[],
	hidden: boolean,
	limit: number,
): Promise<IWalkResult> =>
{
	const found: string[] = []
	let truncated = false

	const visit = async (directory: string, isRoot: boolean): Promise<void> =>
	{
		if (truncated) return

		let entries
		try
		{
			entries = await readdir(directory, { withFileTypes: true })
		} catch (error)
		{
			/** 根目錄不可讀代表整次搜尋無法進行，交由呼叫端轉為統一的失敗訊息 */
			if (isRoot) throw error
			return
		}

		entries.sort((left, right) => left.name.localeCompare(right.name))

		for (const entry of entries)
		{
			if (truncated) return
			if (!hidden && entry.name.startsWith(".")) continue

			const absolute = path.join(directory, entry.name)
			const relative = path.relative(root, absolute).split(path.sep).join("/")

			if (!entry.isDirectory() && matchers.some((matcher) => matcher.test(relative)))
			{
				if (found.length >= limit)
				{
					truncated = true
					return
				}
				found.push(absolute)
			}

			if (entry.isDirectory()) await visit(absolute, false)
		}
	}

	await visit(root, true)
	return { found, truncated }
}

/** 判斷搜尋根目錄是否落在 Location 目錄之外，據以觸發外部目錄授權 (External Directory Authorization) */
const isOutsideLocation = (root: string, location: string): boolean =>
{
	const relative = path.relative(location, root)
	return relative !== "" && (relative.startsWith("..") || path.isAbsolute(relative))
}

/** 取得本次呼叫可用的回傳上限，無效值退回內建 glob 的預設值 */
const resolveLimit = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_SEARCH_LIMIT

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
		 * 匯整目前可讀的權限層 (Permission Layers)：
		 * agent 層與 session 層皆可能承載 deny / ask 規則，
		 * 任一來源不可讀時僅損失說明精度，不影響授權判定。
		 */
		const readPermissionLayers = async (sessionID: Session.ID, agent: Agent.ID): Promise<IPermissionLayers> =>
		{
			let agentRules: IPermissionRule[] | undefined
			let sessionRules: IPermissionRule[] | undefined

			try
			{
				const agents = (await ctx.agent.list()) as unknown
				const list = Array.isArray(agents) ? agents : asRecord(agents)["agents"]
				const current = Array.isArray(list)
					? list.find((item) => asRecord(item)["id"] === String(agent))
					: undefined
				agentRules = normalizePermissionRules(asRecord(current)["permissions"])
			} catch
			{
				/** agent 規則不可讀時該層缺席，求值交由 session 層與預設效果接手 */
			}

			try
			{
				sessionRules = normalizePermissionRules(asRecord(await ctx.session.get({ sessionID }))["permissions"])
			} catch
			{
				/** session 規則不可讀時該層缺席，求值端會以「未命中」回報 */
			}

			return {
				...(agentRules ? { agent: agentRules } : {}),
				...(sessionRules ? { session: sessionRules } : {}),
			}
		}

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
			const layers = await readPermissionLayers(context.sessionID, context.agent)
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
			for (const verdict of evaluation.verdicts) lines.push(`verdict: ${formatVerdict(verdict)}`)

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
				options: { permission: GLOB_ACTION, codemode: false },
				input: {
					type: "object",
					properties: {
						pattern: { type: "string", description: "Glob pattern to match files against" },
						path: {
							type: "string",
							description: "Directory to search. Defaults to the current working directory.",
						},
						hidden: { type: "boolean", description: "Include hidden files and directories (default: false)." },
						limit: {
							type: "number",
							description: `Maximum number of matching files to return (default: ${DEFAULT_SEARCH_LIMIT})`,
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
					const limit = resolveLimit(input.limit)
					const resources = [input.pattern, searchPath]
					const callID = String(context.id)
					const metadata = {
						root: searchPath,
						path: requestedPath,
						hidden,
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
					const stats = await stat(root).catch(() => undefined)
					if (!stats?.isDirectory()) throw new Error(`Search path is not a directory: ${searchPath}`)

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

					const matchers = compileGlob(input.pattern)

					const walked = await walk(root, matchers, hidden, limit).catch(() => undefined)
					/** 走訪失敗一律轉為與內建 glob 一致的「找不到檔案」訊息，避免外洩檔案系統細節 */
					if (!walked) throw new Error(`Unable to find files matching ${input.pattern}`)

					const sorted = [...walked.found].sort()
					const lines = sorted.length === 0 ? ["No files found"] : [...sorted]
					if (walked.truncated)
						lines.push(
							"",
							`(Results are truncated: showing first ${sorted.length} results. Consider using a more specific path or pattern.)`,
						)

					return {
						output: sorted.map((absolute) => ({
							path: path.relative(ctx.location.directory, absolute).split(path.sep).join("/"),
						})),
						content: lines.join("\n"),
						metadata: { count: sorted.length, truncated: walked.truncated },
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
