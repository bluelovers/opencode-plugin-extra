import { DEFAULT_SEARCH_LIMIT } from '@/types/opencode-const';

/**
 * 取得通過檢定的整數選項值 (Integer Option)：
 * 非有限數字 (Finite Number) 或未通過呼叫端的邊界檢定時回傳 `undefined`；
 * 邊界規則與備位值 (Fallback) 屬各選項自身的決策，留在呼叫端表達。
 */
export const resolveIntegerOption = (value: unknown, isValid: (value: number) => boolean): number | undefined =>
	typeof value === "number" && Number.isFinite(value) && isValid(value) ? Math.floor(value) : undefined

/** 取得本次呼叫可用的回傳上限，無效值退回內建 glob 的預設值 */
export const resolveLimit = (value: unknown): number =>
	resolveIntegerOption(value, (limit) => limit > 0) ?? DEFAULT_SEARCH_LIMIT

/** 過濾出陣列中的字串項目 (String Item)，非字串項目一律捨棄 */
export const filterStringItems = (value: readonly unknown[]): string[] =>
	value.filter((item): item is string => typeof item === "string")

/** 取得本次呼叫的目錄深度 (Depth) 上限；無效值不設限，交由 fast-glob 依預設語意搜尋 */
export const resolveDeep = (value: unknown): number | undefined =>
	resolveIntegerOption(value, (deep) => deep >= 0)

/**
 * 還原以 JSON 字串 (JSON String) 傳入的清單 (String List)：
 * 呼叫端可能把陣列序列化後塞進字串欄位，僅在字串確實可解析為
 * JSON 陣列或字串時回傳項目，其餘情況（含形似 JSON 的萬用字元樣式）
 * 一律回傳 `undefined` 交由呼叫端回退，解析失敗不拋錯。
 */
const parseJsonStringList = (value: string): string[] | undefined =>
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
			 * 故不足以構成清單時回退為原值。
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
 * 將輸入值收斂為字串清單 (String List)：
 * 字串先嘗試以 JSON 還原、失敗才包成單元素陣列；
 * 陣列過濾非字串項目，其餘形態回傳空陣列。
 */
export const normalizeStringList = (value: unknown): string[] =>
{
	if (typeof value === "string") return parseJsonStringList(value) ?? [value]
	return Array.isArray(value) ? filterStringItems(value) : []
}
