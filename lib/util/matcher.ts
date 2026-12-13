import picomatch from "picomatch"

/**
 * 以共用的比對語意建立路徑比對器 (Path Matcher)：
 * `dot` 使樣式可命中點開頭路徑段，`nonegate` 將前置 `!` 視為字面 (Literal) 而非否定 (Negate)，
 * 讓規則資源與排除樣式 (Exclude Pattern) 一律按完整路徑 (Full Path) 比對。
 */
export const createGlobMatcher = (resource: string): ((target: string) => boolean) =>
	picomatch(resource, { dot: true, nonegate: true })
