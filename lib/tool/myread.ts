/**
 * `myread`：與內建 `read` 同構的檔案讀取工具 (File Read Tool)。
 *
 * 參數沿用內建 `read`（`path` / `offset` / `limit`）；單次預設讀取行數與內建 `read` 一致。
 * 分頁合約同構：頁面被行數或位元組預算切斷時輸出續頁指標 (Next) 與截斷提示，
 * 負或越界 `offset` 與內建 `read` 一致改讀尾段 (Tail)。
 * 權限 (Permission) 一律以內建 `read` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { stat, readdir, readFile } from "node:fs/promises"
import path from "node:path"
import {
	DEFAULT_READ_LIMIT,
	EXCERPT_CHARS,
	MAX_READ_BYTES,
	OPENCODE_EXTERNAL_DIRECTORY_ACTION,
	OPENCODE_READ_ACTION,
	TAIL_LINES,
} from "../types/opencode-const.js"
import { TOOL_NAME_MYREAD } from "../types/plugin-const.js"
import {
	type IOpenCodePluginContext,
	typeOpenCodeToolDefinition,
} from "../types/opencode.js"
import {
	IMyReadInput,
	INormalizeReadOptions,
	MyReadInputSchema,
	MyReadOutputSchema,
} from './myread/schema.js'
import type { IPermissionObservation } from '@/types/opencode-permission'
import { resolveIntegerOption } from '@/util/options'
import { isOutsideLocation } from '@/util/location'
import { createPermissionAuthorizer } from '@/opencode/permission.js'
import { IMyToolDefinition } from '@/types/types.js'

/** 內建 `read` 的起始行號預設值 (Default Offset)：從第 1 行開始 */
const DEFAULT_READ_OFFSET = 1

/**
 * 將工具輸入 (Tool Input) 收斂為標準化讀取選項 (Normalized Read Options)：
 * `offset` 允許負值以表達尾段讀取，非數值或整數化為 0 時退回預設值；
 * `limit` 非數值或低於 1 時退回內建 `read` 的預設值。呼叫端只消費已解析的結果。
 */
const normalizeReadOptions = (input: IMyReadInput): INormalizeReadOptions =>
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
 * 依內建 `read` 的格式組出檔案內容 (File Content)：
 * 標頭 → 越界提示 → 逐行行號 → 續頁提示，未觸發的提示段略過。
 */
const formatFileContent = (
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
const formatDirectoryContent = (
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

/**
 * 建立 `myread` 的工具定義 (Tool Definition) 與其權限評估觀察 (Permission Observation)：
 * 觀察記錄由外層的 `evaluate` 鉤子寫入，工具定義的拒絕說明讀取同一份記錄，
 * 回傳掛載物 (Tool Mount) 讓兩者共用狀態而不必跨模組宣告可變全域。
 */
export const createMyReadTool = (ctx: IOpenCodePluginContext): IMyToolDefinition =>
{
	/** 逐次呼叫的權限評估觀察 (Permission Observation)，用來指出 ask 是由哪次評估觸發 */
	const observations = new Map<string, IPermissionObservation>()

	/**
	 * 權限評估與拒絕說明共用 `createPermissionAuthorizer`：
	 * 未通過評估時改以指出命中規則的 `Tool.Error` 回報，
	 * 讓模型能據此修正路徑或請求授權，而不是盲目重試。
	 */
	const authorize = createPermissionAuthorizer(ctx, observations)

	const definition = typeOpenCodeToolDefinition({
		name: TOOL_NAME_MYREAD,
		description:
			'Read the contents of a file or directory. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content.',
		options: {
			permission: OPENCODE_READ_ACTION,
			codemode: false,
		},
		input: MyReadInputSchema,
		output: MyReadOutputSchema,
		execute: async (raw, context) =>
		{
			const input = raw as IMyReadInput
			/** `limit: 0` 與內建 `read` 一致直接拒絕，避免靜默換成預設頁長 */
			if (input.limit === 0) throw new Error("limit must be greater than 0")
			const options = normalizeReadOptions(input)
			const target = options.path
			const metadata = {
				path: target,
				offset: options.offset,
				limit: options.limit,
			}

			/**
			 * 兩道閘門與內建 read 同序：
			 * 先區分路徑狀態（不存在 / 是目錄 / 是檔案），再依需要授權外部目錄，
			 * 最後才以 `read` 動作評估路徑。
			 */
			const absolute = path.resolve(ctx.location.directory, target)
			const stats = await stat(absolute).catch(() => null)
			/**
			 * 區分路徑狀態 (Path State)：
			 * 不存在時拋出獨立訊息，讓模型能辨識是路徑錯誤而不是空檔案。
			 */
			if (!stats) throw new Error(`File does not exist: ${target}`)

			if (isOutsideLocation(absolute, ctx.location.directory))
			{
				await authorize({
					context,
					action: OPENCODE_EXTERNAL_DIRECTORY_ACTION,
					resources: [absolute.split(path.sep).join("/")],
					metadata,
				})
			}
			await authorize({ context, action: OPENCODE_READ_ACTION, resources: [target], metadata })

			/**
			 * 目錄走列舉 (Directory Listing)：排序後以 offset / limit 截取並在還有剩餘時輸出續頁指標 (Next)，
			 * 與內建 read 一樣列出目錄內容而非其檔案內容。
			 */
			if (stats.isDirectory())
			{
				const entries = await readdir(absolute, { withFileTypes: true })
				/** 與內建 `read` 一致：目錄優先，同類再以名稱 localeCompare 排序 */
				entries.sort((a, b) =>
					a.isDirectory() === b.isDirectory()
						? a.name.localeCompare(b.name)
						: (a.isDirectory() ? -1 : 1),
				)
				const names = entries.map((entry) => (entry.isDirectory() ? `${entry.name}${path.sep}` : entry.name))
				/** 列舉不套用尾段語意：負 offset 自第 1 條目起列舉 */
				const start = Math.max(DEFAULT_READ_OFFSET, options.offset)
				const selected = sliceLines(names, start, options.limit)
				/** 與內建 `read` 的 list 分頁一致：仍有剩餘條目時，續頁指標指向下一個未讀取的 entry */
				const next = start - 1 + options.limit < names.length ? start + selected.length : undefined
				return {
					output: selected.map((content, index) => ({ line: start + index, content })),
					content: formatDirectoryContent(target, start, selected, next),
					metadata: { count: selected.length, offset: start, next, truncated: next !== undefined },
				}
			}

			/** BOM 屬編碼前綴而非檔案內容，與內建 `read` 一樣解碼時忽略 */
			const text = (await readFile(absolute, "utf8")).replace(/^\uFEFF/, "")
			/** 內建 read 以換行切行；結尾換行不另計一行空行 */
			const lines = text.split(/\r?\n/)
			if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
			const total = lines.length

			/**
			 * 負 offset 與越界 offset 與內建 `read` 同語意：改讀尾段 (Tail)，
			 * 尾段行數取 limit 與 TAIL_LINES 的較小者；其餘情形自 requested 起讀。
			 */
			const requested = options.offset
			const pastEnd = requested > total
			const start = requested < 0 || pastEnd
				? Math.max(DEFAULT_READ_OFFSET, total + 1 - Math.min(options.limit, TAIL_LINES))
				: requested

			/** 以行數與位元組 (Byte) 雙預算收集單頁，任一預算用盡即輸出續頁指標 (Next) */
			const selected: string[] = []
			let size = 0
			let next: number | undefined
			let oversized = false
			for (let index = start - 1; index < total; index++)
			{
				const line = lines[index]
				/** 行數預算：頁面滿額時從下一行續讀 */
				if (selected.length >= options.limit)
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
				output: selected.map((content, index) => ({ line: start + index, content })),
				content: formatFileContent(target, start, selected, {
					pastEndLines: pastEnd ? total : undefined,
					next,
				}),
				metadata: {
					count: selected.length,
					offset: start,
					next,
					truncated: next !== undefined || oversized,
					oversized,
				},
			}
		},
	})

	return { definition, observations }
}
