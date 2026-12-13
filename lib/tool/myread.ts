/**
 * `myread`：與內建 `read` 同構的檔案讀取工具 (File Read Tool)。
 *
 * 參數沿用內建 `read`（`path` / `offset` / `limit`）；單次預設讀取行數與內建 `read` 一致。
 * 權限 (Permission) 一律以內建 `read` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { stat, readdir, readFile } from "node:fs/promises"
import path from "node:path"
import {
	DEFAULT_READ_LIMIT,
	OPENCODE_EXTERNAL_DIRECTORY_ACTION,
	OPENCODE_READ_ACTION,
} from "../types/opencode-const.js"
import { TOOL_NAME_MYREAD } from "../types/plugin-const.js"
import {
	type IOpenCodePluginContext,
	type IOpenCodeToolDefinition,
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
import { createPermissionAuthorizer } from '@/tool/permission'

/** `myread` 工具掛載物 (Tool Mount)：工具定義與其權限評估觀察共用同一份狀態 */
export interface IMyReadTool
{
	/** `myread` 工具定義 (Tool Definition)；交由 `editor.add` 掛載 */
	readonly definition: IOpenCodeToolDefinition
	/** 逐次呼叫的權限評估觀察 (Permission Observation)，由 `evaluate` 鉤子寫入 */
	readonly observations: Map<string, IPermissionObservation>
}

/** 內建 `read` 的起始行號預設值 (Default Offset)：從第 1 行開始 */
const DEFAULT_READ_OFFSET = 1

/**
 * 將工具輸入 (Tool Input) 收斂為標準化讀取選項 (Normalized Read Options)：
 * `offset` / `limit` 非有效正整數時各自退回內建 `read` 的預設值，
 * 呼叫端只消費已解析的結果。
 */
const normalizeReadOptions = (input: IMyReadInput): INormalizeReadOptions =>
({
	path: input.path,
	offset: resolveIntegerOption(input.offset, (offset) => offset >= 1) ?? DEFAULT_READ_OFFSET,
	limit: resolveIntegerOption(input.limit, (limit) => limit > 0) ?? DEFAULT_READ_LIMIT,
})

/**
 * 切出本次要回傳的行區段 (Line Range)：
 * `start` 為 1-based 起始行號，`lines.slice` 以 0-based 取值，
 * 區段可能為空（offset 超過檔案尾），交由呼叫端以「0 行」語意回報。
 */
const sliceLines = (lines: readonly string[], start: number, limit: number): readonly string[] =>
	lines.slice(start - 1, start - 1 + limit)

/** 依內建 `read` 的格式組出檔案內容：首行為行區段標頭，其後逐行冠上行號 (Line Number) */
const formatFileContent = (target: string, start: number, selected: readonly string[]): string =>
{
	const end = selected.length > 0 ? start + selected.length - 1 : start - 1
	const header = `Read file ${target}, lines ${start}-${end}`
	if (selected.length === 0) return header
	const body = selected.map((content, index) => `${start + index}: ${content}`)
	return [header, ...body].join("\n")
}

/** 依內建 `read` 的格式組出目錄內容：首行為條目區段標頭，其後逐項列出 (Directory 以結尾分隔符標示) */
const formatDirectoryContent = (target: string, start: number, selected: readonly string[]): string =>
{
	const end = selected.length > 0 ? start + selected.length - 1 : start - 1
	const header = `Read directory ${target}, entries ${start}-${end}`
	if (selected.length === 0) return header
	return [header, ...selected].join("\n")
}

/**
 * 建立 `myread` 的工具定義 (Tool Definition) 與其權限評估觀察 (Permission Observation)：
 * 觀察記錄由外層的 `evaluate` 鉤子寫入，工具定義的拒絕說明讀取同一份記錄，
 * 回傳掛載物 (Tool Mount) 讓兩者共用狀態而不必跨模組宣告可變全域。
 */
export const createMyReadTool = (ctx: IOpenCodePluginContext): IMyReadTool =>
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
			const options = normalizeReadOptions(raw as IMyReadInput)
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
			const stats = await stat(absolute).catch(() => undefined as null)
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
			 * 目錄走列舉 (Directory Listing)：排序後以 offset / limit 截取，
			 * 與內建 read 一樣列出目錄內容而非其檔案內容。
			 */
			if (stats.isDirectory())
			{
				const entries = await readdir(absolute, { withFileTypes: true })
				const names = entries
					.map((entry) => (entry.isDirectory() ? `${entry.name}${path.sep}` : entry.name))
					.sort()
				const selected = sliceLines(names, options.offset, options.limit)
				return {
					output: selected.map((content, index) => ({ line: options.offset + index, content })),
					content: formatDirectoryContent(target, options.offset, selected),
					metadata: { count: selected.length },
				}
			}

			const text = await readFile(absolute, "utf8")
			/** 內建 read 以換行切行；結尾換行不另計一行空行 */
			const lines = text.split(/\r?\n/)
			if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
			const selected = sliceLines(lines, options.offset, options.limit)
			return {
				output: selected.map((content, index) => ({ line: options.offset + index, content })),
				content: formatFileContent(target, options.offset, selected),
				metadata: { count: selected.length },
			}
		},
	})

	return { definition, observations }
}
