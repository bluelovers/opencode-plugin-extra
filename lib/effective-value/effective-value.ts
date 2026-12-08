/**
 * 設定生效值 (Effective Config Value) 的求值邏輯。
 *
 * 設定的載入結果是一份由低到高優先序排好的文件清單 (Config Entry List)，
 * 並不存在合併後的單一物件；因此不同欄位必須各自決定求值順序：
 * 頂層 key 取最後定義者，政策 (Policy) 則由最早載入者先求值。
 */

/** 權限效果 (Permission Effect)：`deny` 最強、`ask` 次之、`allow` 最弱 */
export type IPermissionEffect = "allow" | "ask" | "deny"

/** 權限規則 (Permission Rule)：與核心的 `Permission.Rule` 結構等價 */
export interface IPermissionRule
{
	/** 規則套用的動作 (Action)；萬用字元樣式允許 `*` */
	readonly action: string
	/** 規則比對的資源樣式 (Resource Pattern)；`*` 可跨越任意分隔字元 */
	readonly resource: string
	/** 規則的判定結果 (Effect) */
	readonly effect: IPermissionEffect
}

/** 設定文件的內容 (Config Info)：頂層欄位以索引屬性承接，求值方式由各欄位自行決定 */
export interface IConfigInfo
{
	/** 工具權限規則 (Tool Permission Rules)，依載入序疊加 */
	readonly permissions?: IPermissionRule[]
	/** 存取政策 (Access Policies)，由最早載入者先求值 */
	readonly policies?: readonly unknown[]
	readonly [key: string]: unknown
}

/** 設定文件 (Config Document)：單一路徑上的一份設定 */
export interface IConfigDocument
{
	readonly type: "document"
	readonly path?: string
	readonly info: IConfigInfo
}

/** 設定目錄來源 (Discovery Source)：僅標示位置，不參與任何求值 */
export interface IConfigDirectory
{
	readonly type: "directory"
	readonly path: string
}

/** 設定條目 (Config Entry)：呼叫端須以由低到高優先序提供 */
export type IConfigEntry = IConfigDocument | IConfigDirectory

/** 規則所屬的權限層 (Permission Layer)：由低到高為 agent → 設定 → session */
export type IPermissionLayer = "agent" | "config" | "session" | "saved"

/** 單一資源的求值結果 (Permission Verdict) */
export interface IPermissionVerdict
{
	/** 本次求值的資源 (Resource) */
	readonly resource: string
	/** 判定效果 (Effect)；無規則命中時為 `ask` */
	readonly effect: IPermissionEffect
	/** 命中的規則 (Matched Rule)；未命中時省略 */
	readonly rule?: IPermissionRule
	/** 命中規則所屬的層 (Layer)；未命中時省略 */
	readonly layer?: IPermissionLayer
}

/** 一次多資源求值的彙整結果 (Permission Evaluation) */
export interface IPermissionEvaluation
{
	/** 依 `deny > ask > allow` 合併後的整體效果 */
	readonly effect: IPermissionEffect
	/** 逐資源的判定；資源為空時亦為空 */
	readonly verdicts: readonly IPermissionVerdict[]
}

/** 權限規則的分層 (Permission Layers)：由低到高為 agent → 設定 → session */
export interface IPermissionLayers
{
	readonly agent?: readonly IPermissionRule[]
	readonly config?: readonly IPermissionRule[]
	readonly session?: readonly IPermissionRule[]
	/** saved「Always Allow」只用來決定 `ask`，不覆寫已得的 `deny` 與 `allow` */
	readonly saved?: readonly IPermissionRule[]
}

/** 求值選項 (Evaluate Options)：大小寫行為可由呼叫端覆寫 */
export interface IPermissionEvaluateOptions
{
	/** 是否忽略大小寫；未指定時依動作與平台推定 */
	readonly caseInsensitive?: boolean
}

/** 路徑類動作 (Path Actions)：這些動作的資源會被當成檔案路徑比對 */
const PATH_ACTIONS = new Set(["external_directory", "read", "edit"])

/** 效果強度序 (Effect Lattice)：數值愈大愈強，用於合併多資源的判定 */
const EFFECT_RANK: Record<IPermissionEffect, number> = { allow: 0, ask: 1, deny: 2 }

/** 權限規則候選項目的可讀欄位 (Permission Rule Candidate Fields)：收斂前一律為 `unknown`，逐欄收窄失敗即略過該規則 */
interface IPermissionRuleCandidateFields
{
	/** 規則套用的動作 (Action) */
	readonly action?: unknown
	/** 規則比對的資源樣式 (Resource Pattern)；缺席時視為 `*` */
	readonly resource?: unknown
	/** 規則的判定結果 (Effect)；無法辨識時略過整條規則 */
	readonly effect?: unknown
}

/** 權限規則來源的可讀欄位 (Permission Rule Source Fields)：外部回傳值的原始欄位，收斂前一律為 `unknown` */
interface IPermissionRuleSourceFields
{
	/** 權限規則 (Permission Rules)；交由 `normalizePermissionRules` 收斂 */
	readonly permissions?: unknown
}

/** agent 清單的可讀欄位 (Agent List Fields)：由清單中定位目前 agent */
interface IAgentListFields
{
	/** 清單中的 agent 項目 (Agent Entries) */
	readonly agents?: unknown
}

/** agent 項目的可讀欄位 (Agent Entry Fields)：讀取 agent 識別與其權限規則 */
interface IAgentEntryFields extends IPermissionRuleSourceFields
{
	/** agent 識別 (Agent ID) */
	readonly id?: unknown
}

/**
 * 將未知值收斂為物件 (Record)，供外部回傳值的防禦性取值使用：
 * 型別參數指名欲讀取的欄位形狀，索引即取得對應欄位型別；
 * 未指名時以 `Record<string, unknown>` 回傳，取值一律為 `unknown`，由呼叫端再行收窄。
 */
export function asRecordEnsure<const T extends object = Record<string, unknown>>(value: unknown | T): T
{
	return typeof value === "object" && value !== null ? (value as T) : {} as T
}

/**
 * 將未知形狀的規則清單收斂為權限規則 (Permission Rule)：
 * 缺少資源時視為 `*`，效果無法辨識的項目直接略過，
 * 使上游來源的形狀差異不會中斷整次求值。
 */
export function normalizePermissionRules(value: unknown): IPermissionRule[]
{
	if (!Array.isArray(value)) return []

	const rules: IPermissionRule[] = []
	for (const item of value)
	{
		if (typeof item !== "object" || item === null) continue
		const record = asRecordEnsure<IPermissionRuleCandidateFields>(item)
		const action = record["action"]
		const resource = record["resource"]
		const effect = record["effect"]
		if (typeof action !== "string") continue
		if (effect !== "allow" && effect !== "ask" && effect !== "deny") continue
		rules.push({
			action,
			resource: typeof resource === "string" ? resource : "*",
			effect,
		})
	}
	return rules
}

/**
 * 從 agent 清單回傳值解析指定 agent 的權限規則 (Agent Permission Rules)：
 * 清單形狀不符或對應不到該 agent 時回傳 `undefined`，
 * 讓呼叫端能區分「該層缺席」與「該層可讀但沒有規則」。
 */
function agentPermissionRules(listed: unknown, agentId: string): IPermissionRule[] | undefined
{
	const list = Array.isArray(listed) ? listed : asRecordEnsure<IAgentListFields>(listed)["agents"]
	if (!Array.isArray(list)) return undefined
	const current = list.find((item) => asRecordEnsure<IAgentEntryFields>(item)["id"] === agentId)
	if (!current) return undefined
	return normalizePermissionRules(asRecordEnsure<IAgentEntryFields>(current)["permissions"])
}

/** 從 session 回傳值解析 session 層的權限規則 (Session Permission Rules)；欄位缺席時為空清單 */
function sessionPermissionRules(session: unknown): IPermissionRule[]
{
	return normalizePermissionRules(asRecordEnsure<IPermissionRuleSourceFields>(session)["permissions"])
}

/**
 * 匯整可讀的權限層 (Readable Permission Layers)：
 * agent 與 session 來源各自以回呼 (Reader) 遲延讀取，
 * 任一來源不可讀或對應不到 agent 時該層缺席，只損失求值精度、不中斷求值。
 * 缺席層的頂替（設定層或省略）屬各工具的決策，留在呼叫端。
 */
export async function readPermissionLayers(
	readAgentList: () => Promise<unknown>,
	agentId: string,
	readSession: () => Promise<unknown>,
): Promise<IPermissionLayers>
{
	let agent: IPermissionRule[] | undefined
	try
	{
		agent = agentPermissionRules(await readAgentList(), agentId)
	} catch
	{
		/** agent 來源不可讀時該層缺席，求值交由其餘層與預設效果接手 */
	}

	let session: IPermissionRule[] | undefined
	try
	{
		session = sessionPermissionRules(await readSession())
	} catch
	{
		/** session 來源不可讀時該層缺席，求值端以「未命中」回報 */
	}

	return { ...(agent ? { agent } : {}), ...(session ? { session } : {}) }
}

/**
 * 取得頂層 key 的生效值 (Effective Top-Level Value)：
 * 由低到高優先序掃描，最後一個定義該 key 的文件勝出。
 * 值為 `undefined` 的文件不參與，目錄來源 (Discovery Source) 一律略過。
 */
export function effectiveTopLevelKey<K extends keyof IConfigInfo>(
	entries: readonly IConfigEntry[],
	key: K,
): IConfigInfo[K] | undefined
{
	for (let i = entries.length - 1; i >= 0; i--)
	{
		const entry = entries[i]
		if (entry.type === "document" && entry.info[key] !== undefined) return entry.info[key]
	}
	return undefined
}

/** 依序解析多個頂層 key，回傳與輸入同鍵的結果 (Effective Top-Level Values) */
export function effectiveTopLevelKeys<K extends keyof IConfigInfo>(
	entries: readonly IConfigEntry[],
	keys: readonly K[],
): Record<K, IConfigInfo[K] | undefined>
{
	const resolved = {} as Record<K, IConfigInfo[K] | undefined>
	for (const key of keys) resolved[key] = effectiveTopLevelKey(entries, key)
	return resolved
}

/**
 * 收集所有設定文件的 `permissions` 規則 (Configured Permission Rules)：
 * 維持載入序而非取最後一份，因為權限以最後命中者勝出 (Last-Match-Wins)，
 * 全部規則都必須留在規則集裡才不會丟失被覆寫前的判定。
 */
export function configPermissionRules(entries: readonly IConfigEntry[]): IPermissionRule[]
{
	const rules: IPermissionRule[] = []
	for (const entry of entries)
	{
		if (entry.type !== "document") continue
		rules.push(...normalizePermissionRules(entry.info.permissions))
	}
	return rules
}

/**
 * 取得政策的求值序 (Policy Evaluation Order)：
 * 維持載入序（由低到高），最早載入者先求值，
 * 因此清單前端的 managed 政策優於所有檔案層政策。
 * 這與頂層 key 的「最後定義者勝出」方向相反。
 */
export function effectivePolicies(entries: readonly IConfigEntry[]): readonly unknown[]
{
	return entries.flatMap((entry) => (entry.type === "document" ? (entry.info.policies ?? []) : []))
}

/**
 * 判定大小寫敏感度 (Case Sensitivity)：
 * 路徑類動作在 Windows 與 macOS 忽略大小寫（磁碟本身不區分），
 * 其餘動作僅在 Windows 忽略。
 */
function ignoresPermissionCase(action: string, options?: IPermissionEvaluateOptions): boolean
{
	if (options?.caseInsensitive !== undefined) return options.caseInsensitive
	if (PATH_ACTIONS.has(action)) return process.platform === "win32" || process.platform === "darwin"
	return process.platform === "win32"
}

/**
 * 萬用字元比對 (Wildcard Match)：僅支援 `*`（可跨越任意分隔字元），
 * 以回溯法保留樣式中多個 `*` 的語意。
 */
function wildcardMatch(pattern: string, value: string, ignoreCase: boolean): boolean
{
	const expected = ignoreCase ? pattern.toLowerCase() : pattern
	const actual = ignoreCase ? value.toLowerCase() : value

	let patternIndex = 0
	let valueIndex = 0
	let starIndex = -1
	let retryIndex = 0
	while (valueIndex < actual.length)
	{
		if (patternIndex < expected.length && expected.charAt(patternIndex) === actual.charAt(valueIndex))
		{
			patternIndex += 1
			valueIndex += 1
			continue
		}
		if (patternIndex < expected.length && expected.charAt(patternIndex) === "*")
		{
			starIndex = patternIndex
			retryIndex = valueIndex
			patternIndex += 1
			continue
		}
		if (starIndex === -1) return false
		patternIndex = starIndex + 1
		retryIndex += 1
		valueIndex = retryIndex
	}
	while (patternIndex < expected.length && expected.charAt(patternIndex) === "*") patternIndex += 1
	return patternIndex === expected.length
}

/** 判定單一規則是否涵蓋本次動作與資源 (Rule Matches) */
function matchesPermissionRule(rule: IPermissionRule, action: string, resource: string, ignoreCase: boolean): boolean
{
	if (!wildcardMatch(rule.action, action, ignoreCase)) return false
	return wildcardMatch(rule.resource, resource, ignoreCase)
}

/**
 * 對單一資源求值 (Evaluate Resource)：
 * 依 agent → 設定 → session 的順序取最後命中者；
 * 結果為 `ask` 或完全未命中時才由 saved 規則接手，
 * 使 saved 只能結案 `ask`，不會反轉已成立的 `deny` 與 `allow`。
 */
function evaluateResource(
	layers: IPermissionLayers,
	action: string,
	resource: string,
	ignoreCase: boolean,
): IPermissionVerdict
{
	const ordered: readonly (readonly [IPermissionRule, IPermissionLayer])[] = [
		...(layers.agent ?? []).map((rule) => [rule, "agent"] as const),
		...(layers.config ?? []).map((rule) => [rule, "config"] as const),
		...(layers.session ?? []).map((rule) => [rule, "session"] as const),
	]

	let matched: IPermissionRule | undefined
	let layer: IPermissionLayer | undefined
	for (let index = ordered.length - 1; index >= 0; index -= 1)
	{
		const candidate = ordered[index]
		if (matchesPermissionRule(candidate[0], action, resource, ignoreCase))
		{
			matched = candidate[0]
			layer = candidate[1]
			break
		}
	}

	if (matched === undefined || matched.effect === "ask")
	{
		const saved = layers.saved ?? []
		for (let index = saved.length - 1; index >= 0; index -= 1)
		{
			const candidate = saved[index]
			if (matchesPermissionRule(candidate, action, resource, ignoreCase))
			{
				matched = candidate
				layer = "saved"
				break
			}
		}
	}

	if (matched === undefined || layer === undefined) return { resource, effect: "ask" }
	return { resource, effect: matched.effect, rule: matched, layer }
}

/**
 * 求值一次權限請求 (Effective Permission)：
 * 逐資源判定後以 `deny > ask > allow` 合併，
 * 與核心的多資源判定保持一致。
 */
export function effectivePermission(
	layers: IPermissionLayers,
	action: string,
	resources: readonly string[],
	options?: IPermissionEvaluateOptions,
): IPermissionEvaluation
{
	if (resources.length === 0) return { effect: "allow", verdicts: [] }

	const ignoreCase = ignoresPermissionCase(action, options)
	const verdicts = resources.map((resource) => evaluateResource(layers, action, resource, ignoreCase))

	let effect: IPermissionEffect = "allow"
	for (const verdict of verdicts)
	{
		if (EFFECT_RANK[verdict.effect] > EFFECT_RANK[effect]) effect = verdict.effect
	}
	return { effect, verdicts }
}

/**
 * 將單一資源的求值結果排成一行 (Permission Verdict Line)：
 * 標出所屬層 (Layer) 與命中規則 (Matched Rule)，未命中規則時省略該尾段。
 */
export function formatPermissionVerdict(verdict: IPermissionVerdict): string
{
	return (
		`${verdict.resource} -> ${verdict.effect} (${verdict.layer ?? "default"})` +
		(verdict.rule ? ` ${JSON.stringify(verdict.rule)}` : "")
	)
}
