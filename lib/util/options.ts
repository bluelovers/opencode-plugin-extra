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
