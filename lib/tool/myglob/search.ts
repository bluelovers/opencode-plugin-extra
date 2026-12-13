/**
 * `myglob` 的搜尋核心 (Search Core)：輸入正規化、忽略判定 (Ignore)、樣式前綴攔截、
 * 上限截斷 (Truncated) 收斂與結果組裝皆為不依賴檔案系統的純邏輯，
 * 與工具外殼的權限閘門及 `fast-glob` 串流分離，契約可獨立驗證。
 */
import path from "node:path"
import { EnumOutputFormat, formatSearchContent, toPosixRelative } from "../../output-format.js"
import { filterStringItems, resolveDeep, resolveLimit } from "@/util/options"
import { createGlobMatcher } from "@/util/matcher"
import type { IMyGlobInput, INormalizeSearchOptions } from "./schema.js"

/** 目錄忽略原因 (Ignore Reason)：指出搜尋目標被忽略規則 (Ignore Rule) 攔下的種類 */
export enum EnumIgnoreReason
{
	/** 版本控制 (VCS) 中繼資料目錄 `.git` 一律排除 */
	VCS = "vcs",
	/** 未指定 hidden 時，點開頭 (Dot Path) 目錄不搜尋 */
	HIDDEN = "hidden",
	/** 命中呼叫端提供的排除樣式 (Exclude Pattern) */
	EXCLUDE = "exclude",
}

/** 恆被排除的版本控制 (VCS) 中繼資料樣式 (Ignore Pattern)：`.git` 目錄一律不搜尋 */
export const IGNORE_PATTERN_VCS = "**/.git/**"
/** 未指定 hidden 時一併排除的點路徑 (Dot Path) 樣式 (Ignore Pattern) */
export const IGNORE_PATTERN_HIDDEN = "**/.*"

/** 目錄忽略原因的對外說明 (Detail)：回報可據以修正的具體理由 */
export const IGNORE_REASON_DETAIL: Record<EnumIgnoreReason, string> =
	{
		[EnumIgnoreReason.VCS]: "the .git directory is always excluded",
		[EnumIgnoreReason.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
		[EnumIgnoreReason.EXCLUDE]: "the directory matches an exclude pattern",
	}

/**
 * 取得樣式的靜態目錄前綴 (Static Directory Prefix)：
 * 逐區段 (Segment) 累積至第一個含萬用字元 (Magic) 的區段為止；
 * 區段之後屬比對語意，無法視為具體目錄。
 */
export const literalDirectoryPrefix = (pattern: string): string =>
{
	const literal: string[] = []
	for (const segment of pattern.split(/[/\\]/))
	{
		if (!segment || /[*?[\]{}()!+@]/.test(segment)) break
		literal.push(segment)
	}
	return literal.join("/")
}

/**
 * 判斷搜尋目標目錄 (Target Directory) 是否落在忽略區域 (Ignored Region)：
 * 以 Location 相對路徑的區段攔截 `.git` 與點開頭 (Dot Path) 目錄，
 * 再以搜尋根目錄 (Root) 相對路徑比對呼叫端的排除樣式 (Exclude Pattern)。
 */
export const ignoreReasonOf = (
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
 * 斷言搜尋目標可被搜尋 (Searchable)：
 * 落在忽略區域時直接拋錯——回傳 0 筆無法區分「無符合項目」與「目錄被忽略」，
 * 明確錯誤讓呼叫端改用 hidden 或改搜其他路徑。
 */
export const assertSearchable = (
	location: string,
	root: string,
	target: string,
	label: string,
	hidden: boolean,
	excludes: readonly string[],
): void =>
{
	const reason = ignoreReasonOf(location, root, target, hidden, excludes)
	if (reason)
	{
		throw new Error(`Search path is ignored: ${label} (${IGNORE_REASON_DETAIL[reason]})`)
	}
}

/**
 * 斷言所有樣式的靜態目錄前綴 (Static Directory Prefix) 可被搜尋：
 * 樣式直接指向被忽略的目錄時，比對階段只會靜默回 0 筆，先於搜尋階段攔截。
 */
export const assertPatternPrefixesSearchable = (
	location: string,
	root: string,
	searchPath: string,
	patterns: readonly string[],
	hidden: boolean,
	excludes: readonly string[],
): void =>
{
	for (const pattern of patterns)
	{
		const prefix = literalDirectoryPrefix(pattern)
		if (!prefix) continue
		const label = path.isAbsolute(prefix)
			? prefix
			: searchPath === "." ? prefix : `${searchPath}/${prefix}`
		assertSearchable(location, root, path.resolve(root, prefix), label, hidden, excludes)
	}
}

/**
 * 斷言樣式清單 (Pattern List) 可被搜尋：
 * 無有效樣式時無從搜尋，直接報錯而非靜默回傳空結果；
 * 絕對路徑只作一個輸入條件——絕對樣式本身已完整指定搜尋位置，
 * 多值陣列與之併用時互相牽制，故限縮為單一字串或僅含一個值的陣列。
 */
export const assertSearchablePatterns = (patterns: readonly string[]): void =>
{
	if (patterns.length === 0) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.")
	if (patterns.length > 1 && patterns.some((pattern) => path.isAbsolute(pattern)))
	{
		throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.")
	}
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
export const normalizeSearchOptions = (input: IMyGlobInput): INormalizeSearchOptions =>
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

/** 搜尋收斂結果 (Search Collection)：符合路徑（已排序）與是否被上限截斷 (Truncated) */
export interface ISearchCollection
{
	/** 已按字序排序的絕對路徑 */
	found: string[]
	/** 收滿上限且仍有符合項目 */
	truncated: boolean
}

/**
 * 逐項消費串流 (Stream) 收斂符合路徑：
 * 達到上限即停止推進並標記截斷 (Truncated)，使串流不必展開整個目錄樹；
 * 結果以字序排序，交由呼叫端組裝輸出。
 */
export const collectSearchEntries = async (
	entries: AsyncIterable<{ readonly path: string }>,
	limit: number,
): Promise<ISearchCollection> =>
{
	const found: string[] = []
	let truncated = false
	for await (const entry of entries)
	{
		/** 已收滿上限：再取得一項即代表尚有符合項目，停止消費以保留串流的提前結束效益 */
		if (found.length >= limit)
		{
			truncated = true
			break
		}
		found.push(entry.path)
	}
	return { found: found.sort(), truncated }
}

/** 搜尋工具結果 (Search Tool Result)：結構化路徑、模型可讀內容與計數中繼資料 */
export interface ISearchToolResult
{
	output: { path: string }[]
	content: string
	metadata: { count: number; truncated: boolean }
}

/**
 * 組裝搜尋結果：絕對路徑轉為 Location 相對 POSIX 形式作為結構化輸出，
 * 內容交由共用的搜尋格式化 (Search Format) 依 report / list 呈現。
 */
export const buildSearchResult = (
	location: string,
	root: string,
	collection: ISearchCollection,
	format: EnumOutputFormat,
): ISearchToolResult =>
({
	output: collection.found.map((absolute) => ({ path: toPosixRelative(location, absolute) })),
	content: formatSearchContent({ root, paths: collection.found, truncated: collection.truncated, format }),
	metadata: { count: collection.found.length, truncated: collection.truncated },
})
