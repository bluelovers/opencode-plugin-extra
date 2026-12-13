/**
 * `myread` 的分頁核心 (Paging Core)：輸入正規化、雙預算切頁、尾段讀取、目錄列舉與內容格式化
 * 皆為無 I/O 的純函式，與工具外殼的權限閘門及檔案系統存取分離，契約可獨立驗證。
 */
import path from "node:path"
import {
	DEFAULT_READ_LIMIT,
	EXCERPT_CHARS,
	MAX_READ_BYTES,
	TAIL_LINES,
} from "@/types/opencode-const"
import { resolveIntegerOption } from "@/util/options"
import type { IMyReadInput, INormalizeReadOptions } from "./schema.js"

/** 內建 `read` 的起始行號預設值 (Default Offset)：從第 1 行開始 */
const DEFAULT_READ_OFFSET = 1

/**
 * 將工具輸入 (Tool Input) 收斂為標準化讀取選項 (Normalized Read Options)：
 * `offset` 允許負值以表達尾段讀取，非數值或整數化為 0 時退回預設值；
 * `limit` 非數值或低於 1 時退回內建 `read` 的預設值。呼叫端只消費已解析的結果。
 */
export const normalizeReadOptions = (input: IMyReadInput): INormalizeReadOptions =>
({
	path: input.path,
	offset: resolveIntegerOption(input.offset, (offset) => offset >= 1 || offset < 0) ?? DEFAULT_READ_OFFSET,
	limit: resolveIntegerOption(input.limit, (limit) => limit >= 1) ?? DEFAULT_READ_LIMIT,
})

/**
 * 切出本次要回傳的行區段 (Line Range)：
 * `start` 為 1-based 起始行號，`lines.slice` 以 0-based 取值，
 * 區段可能為空（offset 超過檔案尾），交由呼叫端以「0 行」語意回報。
 */
const sliceLines = (lines: readonly string[], start: number, limit: number): readonly string[] =>
	lines.slice(start - 1, start - 1 + limit)

/**
 * 解碼後文字切為行 (Text Lines)：
 * 忽略 BOM 前綴、以換行切行，結尾換行不另計一行空行。
 */
export const toTextLines = (text: string): string[] =>
{
	const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/)
	if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
	return lines
}

/** 文字頁解析結果 (Text Page Result)：本頁範圍、續頁指標與越界／超長行狀態 */
export interface ITextPageResult
{
	/** 本頁實際起始行 (1-based)，尾段讀取時不等於請求的 offset */
	start: number
	/** offset 超過檔尾、已改讀尾段時的檔案總行數；否則為 `undefined` */
	pastEndLines: number | undefined
	/** 本頁收錄的行 */
	selected: readonly string[]
	/** 下一頁起始行；讀到檔尾時為 `undefined` */
	next: number | undefined
	/** 本頁以超長行摘錄 (Excerpt) 代替整行 */
	oversized: boolean
}

/**
 * 以行數與位元組 (Byte) 雙預算解析單一文字頁 (Text Page)：
 * 負或越界 offset 改讀尾段 (Tail)，任一預算用盡即輸出續頁指標 (Next)，
 * 超長行只給摘錄、頁面觸及 NUL 時以二進位錯誤中止。
 */
export const resolveTextPage = (
	lines: readonly string[],
	offset: number,
	limit: number,
	target: string,
): ITextPageResult =>
{
	const total = lines.length
	/**
	 * 尾段行數取 limit 與 TAIL_LINES 的較小者；
	 * 越界時以該區間起算實際起始行，其餘情形自 offset 起讀。
	 */
	const pastEnd = offset > total
	const start = offset < 0 || pastEnd
		? Math.max(DEFAULT_READ_OFFSET, total + 1 - Math.min(limit, TAIL_LINES))
		: offset

	const selected: string[] = []
	let size = 0
	let next: number | undefined
	let oversized = false
	for (let index = start - 1; index < total; index++)
	{
		const line = lines[index]
		/** 行數預算：頁面滿額時從下一行續讀 */
		if (selected.length >= limit)
		{
			next = index + 1
			break
		}
		const lineBytes = Buffer.byteLength(line, "utf8")
		/** 收入頁面的成本含換行分隔；會使頁面超過位元組預算的行留給下一頁 */
		const cost = lineBytes + 1
		if (selected.length > 0 && size + cost > MAX_READ_BYTES)
		{
			next = index + 1
			break
		}
		/** 二進位偵測：頁面觸及的行含 NUL 即非文字檔，與內建 `read` 一樣中止 */
		if (line.includes("\u0000")) throw new Error(`File is binary: ${target}`)
		/** 超長行永不整行回傳：只給摘錄 (Excerpt)，下一頁直接跳過該行 */
		if (selected.length === 0 && lineBytes > MAX_READ_BYTES)
		{
			selected.push(line.slice(0, EXCERPT_CHARS))
			oversized = true
			next = index + 2
			break
		}
		selected.push(line)
		size += cost
	}

	return {
		start,
		pastEndLines: pastEnd ? total : undefined,
		selected,
		next,
		oversized,
	}
}

/** 目錄頁解析結果 (Directory Page Result)：本頁範圍、條目與續頁指標 */
export interface IDirectoryPageResult
{
	/** 本頁實際起始條目序號 (1-based) */
	start: number
	/** 本頁收錄的條目 */
	selected: readonly string[]
	/** 下一頁起始序號；列舉完畢時為 `undefined` */
	next: number | undefined
}

/**
 * 解析目錄列舉的單頁 (Directory Page)：
 * 負 offset 不套用尾段語意、自第 1 條目起列舉；
 * 續頁指標與內建 `read` 的 list 分頁公式一致，仍有剩餘條目時指向下一個未讀取的 entry。
 */
export const resolveDirectoryPage = (
	names: readonly string[],
	offset: number,
	limit: number,
): IDirectoryPageResult =>
{
	const start = Math.max(DEFAULT_READ_OFFSET, offset)
	const selected = sliceLines(names, start, limit)
	const next = start - 1 + limit < names.length ? start + selected.length : undefined
	return { start, selected, next }
}

/** 目錄條目 (Directory Entry)：`readdir` 的 `Dirent` 以此結構相容 */
export interface IDirectoryEntry
{
	readonly name: string
	isDirectory(): boolean
}

/**
 * 列舉目錄名稱 (Directory Names)：
 * 與內建 `read` 一致——目錄優先，同類以名稱 localeCompare 排序，目錄附結尾分隔符 (Separator)。
 */
export const listDirectoryNames = (entries: readonly IDirectoryEntry[]): string[] =>
{
	const sorted = [...entries].sort((a, b) =>
		a.isDirectory() === b.isDirectory()
			? a.name.localeCompare(b.name)
			: (a.isDirectory() ? -1 : 1),
	)
	return sorted.map((entry) => (entry.isDirectory() ? `${entry.name}${path.sep}` : entry.name))
}

/**
 * 依內建 `read` 的格式組出檔案內容 (File Content)：
 * 標頭 → 越界提示 → 逐行行號 → 續頁提示，未觸發的提示段略過。
 */
export const formatFileContent = (
	target: string,
	start: number,
	selected: readonly string[],
	notice: { readonly pastEndLines?: number; readonly next?: number },
): string =>
{
	const end = selected.length > 0 ? start + selected.length - 1 : start - 1
	const header = `Read file ${target}, lines ${start}-${end}`
	const segments: string[] = [header]
	/** 越界 offset已改讀尾段：告知實際檔尾行數，避免模型以原 offset 反覆重試 */
	if (notice.pastEndLines !== undefined)
	{
		segments.push(`(offset is past the end; the file has ${notice.pastEndLines} lines)`)
	}
	segments.push(...selected.map((content, index) => `${start + index}: ${content}`))
	/** 續頁提示是模型取得下一頁起點的入口，句式與內建 `read` 保持一致 */
	if (notice.next !== undefined)
	{
		segments.push(`[Output truncated. Continue reading with offset: ${notice.next}]`)
	}
	return segments.join("\n")
}

/**
 * 依內建 `read` 的格式組出目錄內容 (Directory Content)：
 * 首行為條目區段標頭，其後逐項列出 (Directory 以結尾分隔符標示)，有續頁時附同一句式提示。
 */
export const formatDirectoryContent = (
	target: string,
	start: number,
	selected: readonly string[],
	next?: number,
): string =>
{
	const end = selected.length > 0 ? start + selected.length - 1 : start - 1
	const segments = [`Read directory ${target}, entries ${start}-${end}`, ...selected]
	/** 與檔案頁共用同一續頁句式，模型據此以 entry offset 續讀目錄 */
	if (next !== undefined)
	{
		segments.push(`[Output truncated. Continue reading with offset: ${next}]`)
	}
	return segments.join("\n")
}
