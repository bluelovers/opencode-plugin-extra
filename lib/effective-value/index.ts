/**
 * `effective-value`：回報設定的最終生效值 (Effective Config Value)。
 *
 * 頂層 key 依「最後定義者勝出」求值，政策 (Policy) 依「最早載入者先求值」，
 * 權限 (Permission) 由 agent → 設定 → session 三層疊加後以最後命中者勝出，
 * saved 規則只接手 `ask`。
 */
import { Plugin } from "@opencode/plugin"
import { Schema } from "effect"
import { parseJSONC } from "jsonc-handler"
import { readFile, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
	configPermissionRules,
	effectivePermission,
	effectivePolicies,
	effectiveTopLevelKeys,
	normalizePermissionRules,
} from "./effective-value.js"
import type { IConfigEntry, IConfigInfo, IPermissionLayers, IPermissionRule } from "./effective-value.js"

/** 設定檔名 (Config File Names)：與核心 discovery 同序，愈後者在同目錄內愈優先 */
const CONFIG_FILE_NAMES = ["opencode.json", "opencode.jsonc"]

/** 未指定要解析的欄位時，預設回報的頂層 key (Default Keys) */
const DEFAULT_KEYS = ["permissions", "policies"]

/** 輸出結構 (Output Schema)：值一律序列化為字串，避免結構隨設定欄位變動而失效 */
const EffectiveValueOutputSchema = Schema.Struct({
	sources: Schema.Array(Schema.String),
	documents: Schema.Number,
	topLevel: Schema.Array(Schema.Struct({ key: Schema.String, value: Schema.String })),
	configuredRules: Schema.Array(
		Schema.Struct({ action: Schema.String, resource: Schema.String, effect: Schema.String }),
	),
	policyCount: Schema.Number,
	permissionEffect: Schema.String,
	permission: Schema.Array(
		Schema.Struct({
			resource: Schema.String,
			effect: Schema.String,
			rule: Schema.String,
			layer: Schema.String,
		}),
	),
	notes: Schema.Array(Schema.String),
})

/** `effective_value` 工具輸入 (Tool Input) */
interface IEffectiveValueInput
{
	/** 單一頂層 key (Top-Level Key) */
	readonly key?: string
	/** 多個頂層 key；未指定時使用預設清單 */
	readonly keys?: readonly string[]
	/** 要求值的權限動作 (Permission Action) */
	readonly action?: string
	/** 要比對的資源；未指定時以 `*` 求值 */
	readonly resources?: readonly string[]
	/** 規則所屬的 agent；未指定時使用目前 session 的 agent */
	readonly agent?: string
}

/** 一份設定來源 (Config Source)：解析後的條目與其檔案路徑 */
interface IConfigSource
{
	readonly entry: IConfigEntry
	readonly source: string
}

/** 設定收集結果 (Config Collection)：條目、實際讀到的檔案與過程中的告警 */
interface IConfigCollection
{
	readonly entries: readonly IConfigEntry[]
	readonly sources: readonly string[]
	readonly notes: readonly string[]
}

/** 將未知值收斂為物件，供防禦性取值使用 */
const asRecord = (value: unknown): Record<string, unknown> =>
	typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}

/**
 * 解析 JSONC 設定 (Parse Config Document)：
 * 解析器集中在這個包裝函式 (Wrapper) 內，更換實作時不會波及呼叫端。
 */
const parseJSONC = (text: string): unknown => parseJSONC(text)

/** 定位目錄內的設定檔：同目錄內候選名稱愈後愈優先，與核心的更新路徑一致 */
const findConfigFile = async (directory: string): Promise<string | undefined> =>
{
	let found: string | undefined
	for (const name of CONFIG_FILE_NAMES)
	{
		const candidate = path.join(directory, name)
		const stats = await stat(candidate).catch(() => undefined)
		if (stats?.isFile()) found = candidate
	}
	return found
}

/** 讀取單一目錄的設定文件；缺檔時回傳 undefined，由呼叫端略過該來源 */
const readConfigSource = async (directory: string): Promise<IConfigSource | undefined> =>
{
	const filepath = await findConfigFile(directory)
	if (!filepath) return undefined

	const text = await readFile(filepath, "utf8").catch(() => undefined)
	if (text === undefined) return undefined

	const info = parseJSONC(text)
	if (typeof info !== "object" || info === null || Array.isArray(info)) return undefined

	return { entry: { type: "document", path: filepath, info: info as IConfigInfo }, source: filepath }
}

/**
 * 依優先序收集設定條目 (Collect Config Entries)：
 * 輸入目錄由低到高排列，因此先讀到的來源在求值時被後讀到的覆寫。
 * 解析失敗的檔案只留下告警，不中斷其餘來源。
 */
const collectConfigEntries = async (directories: readonly string[]): Promise<IConfigCollection> =>
{
	const entries: IConfigEntry[] = []
	const sources: string[] = []
	const notes: string[] = []

	for (const directory of directories)
	{
		let source: IConfigSource | undefined
		try
		{
			source = await readConfigSource(directory)
		} catch (error)
		{
			notes.push(`unreadable config document in ${directory}: ${String(error)}`)
			continue
		}
		if (!source) continue
		entries.push(source.entry)
		sources.push(source.source)
	}

	return { entries, sources, notes }
}

export default Plugin.define({
	id: "effective-value",
	async setup(ctx)
	{
		const tool = await ctx.tool.transform((editor) =>
		{
			editor.add({
				name: "effective_value",
				description:
					"Report effective configuration values: top-level keys (last defined document wins), " +
					"policy evaluation order (earliest loaded first), and the permission verdict for an action. " +
					"Reads only the project and global opencode.json(c) documents.",
				options: { codemode: false },
				input: {
					type: "object",
					properties: {
						key: { type: "string", description: "Single top-level configuration key to resolve." },
						keys: {
							type: "array",
							items: { type: "string" },
							description: "Top-level keys to resolve. Defaults to permissions and policies.",
						},
						action: {
							type: "string",
							description: 'Permission action to evaluate, for example "glob" or "edit".',
						},
						resources: {
							type: "array",
							items: { type: "string" },
							description: 'Resources evaluated against the action. Defaults to ["*"].',
						},
						agent: {
							type: "string",
							description: "Agent id whose permission rules are used. Defaults to the current session agent.",
						},
					},
					additionalProperties: false,
				},
				output: EffectiveValueOutputSchema,
				execute: async (raw, context) =>
				{
					const input = raw as IEffectiveValueInput
					const keys = input.keys ?? (input.key ? [input.key] : DEFAULT_KEYS)

					/**
					 * 來源目錄由低到高排列：
					 * 全域設定低於專案設定，與核心的載入序一致。
					 */
					const globalDirectory =
						process.env.OPENCODE_CONFIG_DIR ?? path.join(os.homedir(), ".config", "opencode")
					const projectDirectory = ctx.location.directory
					const directories =
						globalDirectory === projectDirectory ? [projectDirectory] : [globalDirectory, projectDirectory]

					const collection = await collectConfigEntries(directories)
					const resolved = effectiveTopLevelKeys(collection.entries, keys)
					const configured = configPermissionRules(collection.entries)
					const policies = effectivePolicies(collection.entries)
					const notes = [...collection.notes]

					/** 讀取 agent 層規則：不可讀時回傳 undefined，改以設定文件的規則頂替 */
					const readAgentRules = async (): Promise<IPermissionRule[] | undefined> =>
					{
						try
						{
							const listed = await ctx.agent.list() as unknown
							const list = Array.isArray(listed) ? listed : asRecord(listed)["agents"]
							const target = input.agent ?? String(context.agent)
							const current = Array.isArray(list)
								? list.find((item) => asRecord(item)["id"] === target)
								: undefined
							if (!current) return undefined
							return normalizePermissionRules(asRecord(current)["permissions"])
						} catch
						{
							return undefined
						}
					}

					/** 讀取 session 層規則：不可讀時省略該層，只損失求值精度 */
					const readSessionRules = async (): Promise<IPermissionRule[] | undefined> =>
					{
						try
						{
							const session = await ctx.session.get({ sessionID: context.sessionID })
							return normalizePermissionRules(asRecord(session)["permissions"])
						} catch
						{
							return undefined
						}
					}

					const agentRules = await readAgentRules()
					const sessionRules = await readSessionRules()

					/**
					 * 伺服器已把設定文件的 `permissions` 併入 agent 規則，
					 * 因此 agent 可讀時不再重複疊加，避免同一批規則出現兩次。
					 */
					const layers: IPermissionLayers = agentRules
						? { agent: agentRules, ...(sessionRules ? { session: sessionRules } : {}) }
						: { config: configured, ...(sessionRules ? { session: sessionRules } : {}) }
					if (agentRules) notes.push("configured permissions are already merged into the agent rules")

					notes.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask')
					notes.push(
						"managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read",
					)

					const topLevel = keys.map((key) =>
					{
						const value = resolved[key]
						return { key, value: value === undefined ? "undefined" : JSON.stringify(value) }
					})

					let permissionEffect = "none"
					let permission: { resource: string; effect: string; rule: string; layer: string }[] = []
					if (input.action)
					{
						const resources = input.resources ?? ["*"]
						const evaluation = effectivePermission(layers, input.action, resources)
						permissionEffect = evaluation.effect
						permission = evaluation.verdicts.map((verdict) => ({
							resource: verdict.resource,
							effect: verdict.effect,
							rule: verdict.rule ? JSON.stringify(verdict.rule) : "",
							layer: verdict.layer ?? "default",
						}))
					}

					const lines: string[] = []
					lines.push(`Effective configuration from ${collection.entries.length} document(s).`)
					if (collection.sources.length === 0)
						lines.push("  (no opencode.json(c) found in the project or global config directory)")
					for (const source of collection.sources) lines.push(`  - ${source}`)

					lines.push("")
					lines.push("top-level keys (last defined document wins):")
					for (const item of topLevel) lines.push(`  ${item.key} = ${item.value}`)

					lines.push("")
					lines.push(`configured permission rules (load order, ${configured.length}):`)
					if (configured.length === 0) lines.push("  (none)")
					configured.forEach((rule, index) => lines.push(`  ${index + 1}. ${JSON.stringify(rule)}`))

					lines.push("")
					lines.push(`policy items in evaluation order (earliest loaded first, ${policies.length}):`)
					lines.push(policies.length === 0 ? "  (none)" : `  ${JSON.stringify(policies)}`)

					if (input.action)
					{
						lines.push("")
						lines.push(`permission for action "${input.action}":`)
						lines.push(`  resources: ${JSON.stringify(input.resources ?? ["*"])}`)
						lines.push(`  effect: ${permissionEffect}`)
						for (const verdict of permission)
							lines.push(`  ${verdict.resource} -> ${verdict.effect} (${verdict.layer}) ${verdict.rule}`)
					}

					lines.push("")
					lines.push("notes:")
					for (const note of notes) lines.push(`  - ${note}`)

					return {
						output: {
							sources: [...collection.sources],
							documents: collection.entries.length,
							topLevel,
							configuredRules: configured.map((rule) => ({
								action: rule.action,
								resource: rule.resource,
								effect: rule.effect,
							})),
							policyCount: policies.length,
							permissionEffect,
							permission,
							notes,
						},
						content: lines.join("\n"),
						metadata: { documents: collection.entries.length, keys: keys.length },
					}
				},
			})
		})

		return async () =>
		{
			await tool.dispose()
		}
	},
})
