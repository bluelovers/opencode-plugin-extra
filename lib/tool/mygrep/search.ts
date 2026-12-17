/**
 * `mygrep` 的搜尋核心 (Search Core)：輸入正規化、檔案發現 (Discovery)、
 * 行比對 (Line Matching) 與結果組裝皆為不依賴權限系統的純邏輯，
 * 與工具外殼的權限閘門分離，契約可獨立驗證。
 */
import path from "upath2"
import { sep } from "node:path"
import { readFile } from "node:fs/promises"
import fastGlob, { globStream, type Options as IFastGlobOptions } from "fast-glob"
import { Schema } from "effect"
import { MESSAGE_TEXT, toPosixRelative } from "../../output-format.js"
import { normalizeStringList, resolveLimit } from "@/util/options"
import { createGlobMatcher } from "@/util/matcher"
import {
	IGNORE_PATTERN_HIDDEN,
	IGNORE_PATTERN_VCS,
	IGNORE_REASON_DETAIL,
	type IPatternIgnoreVerdict,
} from "../myglob/search.js"
import type { IMyGrepInput, INormalizeGrepOptions } from "./schema.js"
import { IOpenCodeToolResult } from '@/types/opencode-tool.js'

/** 比對結果 (Grep Match)：命中的絕對路徑 (Absolute Path)、行號 (Line Number) 與該行原文 */
export interface IGrepMatch
{
	path: string
	line: number
	text: string
}

/** 搜尋收斂結果 (Search Collection)：命中清單與是否被上限截斷 (Truncated) */
export interface IGrepCollection
{
	matches: IGrepMatch[]
	truncated: boolean
}

/** 搜尋目標 (Search Target)：已解析的絕對路徑與其型態，檔案目標直接比對、目錄目標逐檔發現 */
export interface IGrepSearchTarget
{
	root: string
	isFile: boolean
}

/**
 * 將工具輸入 (Tool Input) 收斂為標準化搜尋選項 (Normalized Search Options)：
 * `path` 與 `exclude` 支援字串或字串陣列（含以 JSON 字串傳入的陣列），
 * 字面 "undefined" / "null" 與內建工具同樣視為未指定；
 * `path` 缺席或全為字面空值時退回目前工作目錄。
 */
export const normalizeGrepOptions = (input: IMyGrepInput): INormalizeGrepOptions =>
{
	/** 模型有時會把未傳入的欄位寫成字面 "undefined" / "null"，與內建 glob 同樣視為未指定 */
	const paths = normalizeStringList(input.path).filter((item) => item !== "undefined" && item !== "null")
	return {
		...input,
		path: paths.length > 0 ? paths : ["."],
		exclude: normalizeStringList(input.exclude),
		literal: input.literal ?? false,
		caseSensitive: input.caseSensitive ?? true,
		limit: resolveLimit(input.limit),
	}
}

/** 跳脫正規表示式中的元字元 (Meta Character)，供 literal 模式逐字比對 */
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * 編譯比對用的正規表示式 (Regular Expression)：
 * `literal` 以跳脫後的字面文字比對（等價 ripgrep 的 `--fixed-strings`），
 * `caseSensitive` 預設開啟，關閉時附加 `i` 旗標。
 * 不加 `g` 旗標使 `test` 不受 `lastIndex` 狀態影響，可安全地逐行呼叫；
 * 樣式無效時轉為可修正的錯誤訊息。
 */
export const createGrepMatcher = (pattern: string, literal: boolean, caseSensitive: boolean): RegExp =>
{
	try
	{
		return new RegExp(literal ? escapeRegExp(pattern) : pattern, caseSensitive ? "" : "i")
	}
	catch (error)
	{
		throw new Error(`Invalid regular expression in pattern ${pattern}: ${String(error)}`)
	}
}

/**
 * 以 `fast-glob` 的 `globStream` 逐檔吐出 root 下的絕對路徑 (Absolute Path)：
 * `hidden` 不開放時以點路徑負向樣式排除 dotfile，`.git` 一律排除，
 * 呼叫端的排除樣式 (Exclude Pattern) 追加於固定規則之後以提早剪枝 (Prune)。
 * 無權讀取的分支由 `suppressErrors` 略過而不中斷整次搜尋。
 */
async function* discoverGrepFiles(root: string, exclude: readonly string[]): AsyncGenerator<string>
{
	const opts: IFastGlobOptions = {
		cwd: root,
		absolute: true,
		dot: false,
		suppressErrors: true,
		ignore: [
			IGNORE_PATTERN_VCS,
			IGNORE_PATTERN_HIDDEN,
			...exclude,
		],
		unique: true,
		onlyFiles: true,
	}

	/** fast-glob 的 globStream 型別未依模式收窄項目型別，字串模式實際吐出的是路徑字串 */
	const stream = fastGlob.globStream("**/*", opts) as AsyncIterable<string>

	for await (const entry of stream) yield entry
}

/**
 * 逐目標收斂命中行 (Matching Line)：
 * 檔案目標直接比對，目錄目標經檔案發現後逐檔比對；
 * `include` / `exclude` 以「root 相對路徑或檔名任一命中」判定，
 * 使 `*.ts` 這類樣式可命中任意層級（與 ripgrep 的 `--glob` 語意向齊）。
 *
 * 收滿上限後再遇命中即標記截斷 (Truncated) 並停止，
 * 使串流不必展開整個目錄樹；恰好收滿上限且無更多命中時不標記。
 * 讀取失敗（無權限等）與含 NUL 的二進位檔略過，不中斷整次搜尋。
 */
export const collectGrepMatches = async (
	targets: readonly IGrepSearchTarget[],
	options: INormalizeGrepOptions,
): Promise<IGrepCollection> =>
{
	/**
	 * 比對器 (Matcher) 於迴圈外一次建置：行比對與 glob 判決皆跨檔案重複使用，
	 * 逐檔重建只會重複支付正規表示式的編譯成本
	 */
	const lineMatcher = createGrepMatcher(options.pattern, options.literal, options.caseSensitive)
	const include = options.include ? createGlobMatcher(options.include) : undefined
	const excludeMatchers = options.exclude.map((pattern) => createGlobMatcher(pattern))

	/**
	 * 判決錨點 (Match Anchor)：目錄目標取 root 相對路徑以表達層級約束，
	 * 檔案目標的 root 即檔案自身、相對路徑無辨識力，故退回檔名
	 */
	const relativeOf = (target: IGrepSearchTarget, absolute: string): string =>
		target.isFile ? path.basename(absolute) : toPosixRelative(target.root, absolute)

	/**
	 * 兩種判決的剔除方向相反：include 需兩錨點同時落空才剔除，
	 * exclude 任一錨點命中即剔除
	 */
	const accepted = (target: IGrepSearchTarget, absolute: string): boolean =>
	{
		const relative = relativeOf(target, absolute)
		const base = path.basename(absolute)
		if (include && !include(relative) && !include(base)) return false
		return !excludeMatchers.some((matcher) => matcher(relative) || matcher(base))
	}

	/** 累積狀態跨目標共用：truncated 置真後，尚未處理的檔案與目標一律提前退出 */
	const matches: IGrepMatch[] = []
	let truncated = false

	const searchFile = async (target: IGrepSearchTarget, absolute: string): Promise<void> =>
	{
		/** 已截斷即免讀檔；未通過 include / exclude 判決者不進入比對 */
		if (truncated || !accepted(target, absolute)) return
		/** 讀取失敗以 null 哨兵 (Sentinel) 表達，與含 NUL 的二進位偵測在此合流早退 */
		const text = await readFile(absolute, "utf8").catch((): string | null => null)
		if (text === null || text.includes("\0")) return
		/** 以通用換行 (CRLF / LF) 切行，避免行尾殘留 `\r` 使比對落空 */
		const lines = text.split(/\r?\n/)
		for (let index = 0; index < lines.length; index++)
		{
			/** 未命中行先行跳過，使上限判斷只發生在真命中上 */
			if (!lineMatcher.test(lines[index])) continue
			/**
			 * 先判上限再入列：多出的這筆命中證明上限之外仍有結果，
			 * 才是標記截斷 (Truncated) 的時機
			 */
			if (matches.length >= options.limit)
			{
				truncated = true
				return
			}
			/** 行號以 1 起算，與編輯器及 ripgrep 的呈現對齊 */
			matches.push({ path: absolute, line: index + 1, text: lines[index] })
		}
	}

	/**
	 * 依序處理各目標：檔案目標直接比對，目錄目標先經檔案發現再逐檔比對；
	 * 任一目標截斷後整輪提前結束
	 */
	for (const target of targets)
	{
		if (truncated) break
		if (target.isFile)
		{
			await searchFile(target, target.root)
			continue
		}
		/** 逐檔推進並即時檢查截斷，達上限的當下即停，不再展開後續目錄 */
		for await (const absolute of discoverGrepFiles(target.root, options.exclude))
		{
			await searchFile(target, absolute)
			if (truncated) break
		}
	}
	return { matches, truncated }
}

/**
 * 組裝搜尋內容 (Search Content)：
 * `Found N matches` 標頭後逐檔分組——絕對路徑、`---` 分隔線與 `Line N: 原文`，
 * 路徑以平台原生分隔符 (Native Separator) 呈現；
 * 截斷提示沿用共用的搜尋文案 (Search Message)，被忽略目標附於尾端標示其無效。
 * 無命中時回傳零結果訊息，與內建工具的空結果同向。
 */
export const formatGrepContent = (
	matches: readonly IGrepMatch[],
	truncated: boolean,
	ignored: readonly IPatternIgnoreVerdict[],
): string =>
{
	const lines: string[] = []
	if (matches.length === 0)
	{
		lines.push(MESSAGE_TEXT.search.noMatches)
	}
	else
	{
		lines.push(MESSAGE_TEXT.search.found(matches.length))
		let currentPath: string | undefined
		for (const match of matches)
		{
			if (match.path !== currentPath)
			{
				currentPath = match.path
				lines.push(match.path.split("/").join(sep), MESSAGE_TEXT.search.separator)
			}
			lines.push(`Line ${match.line}: ${match.text}`)
		}
	}
	if (truncated)
	{
		lines.push("", MESSAGE_TEXT.search.truncated(matches.length))
	}
	/** 被忽略目標以方括號句式附於尾端，與截斷提示同式，模型可據以修正輸入 */
	if (ignored.length > 0)
	{
		lines.push(`[Ignored paths (invalid): ${ignored.map((verdict) => `${verdict.pattern} (${IGNORE_REASON_DETAIL[verdict.reason]})`).join(", ")}]`)
	}
	return lines.join("\n")
}

/** 搜尋結果中繼資料 (Result Metadata)：計數、截斷狀態與被忽略目標清單 */
export type IGrepResultMetadata = {
	/** 命中總數 (Count) */
	count: number
	/** 收滿上限且仍有命中 */
	truncated: boolean
	/** 被忽略而未參與搜尋的目標清單 (Ignored Paths) */
	ignored: readonly IPatternIgnoreVerdict[]
}

/**
 * CodeMode 輸出結構 (Codemode Output Schema)：描述 `IGrepToolResult.output`
 * 的結構化命中清單，供工具定義的 `options.codemode.output` 引用。
 */
export const GrepToolResultOutputSchema = Schema.Array(
	Schema.Struct({
		path: Schema.String,
		line: Schema.Number,
		text: Schema.String,
	}),
)

/** 搜尋工具結果 (Grep Tool Result)：結構化命中、模型可讀內容與結果中繼資料 */
export interface IGrepToolResult extends IOpenCodeToolResult<IGrepResultMetadata, typeof GrepToolResultOutputSchema>
{
	// output: { path: string; line: number; text: string }[]
	// content: string
	// metadata: IGrepResultMetadata
}

/**
 * 組裝搜尋結果：絕對路徑轉為 Location 相對 POSIX 形式作為結構化輸出，
 * 內容交由共用的搜尋格式化依命中分組呈現；
 * 被忽略目標 (Ignored Paths) 不中斷搜尋，但須附於內容尾端標示其無效。
 */
export const buildGrepResult = (
	location: string,
	collection: IGrepCollection,
	ignored: readonly IPatternIgnoreVerdict[],
): IGrepToolResult =>
{
	return {
		output: collection.matches.map((match) => ({
			path: toPosixRelative(location, match.path),
			line: match.line,
			text: match.text,
		})),
		content: formatGrepContent(collection.matches, collection.truncated, ignored),
		metadata: { count: collection.matches.length, truncated: collection.truncated, ignored },
	}
}
