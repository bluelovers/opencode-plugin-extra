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
import path from "upath2"
import {
	OPENCODE_EXTERNAL_DIRECTORY_ACTION,
	EnumOpenCodeToolName,
} from "../types/opencode-const.js"
import { EnumMyToolName } from "../types/plugin-const.js"
import {
	type IOpenCodePluginContext,

} from "../types/opencode.js"
import {
	IMyReadInput,
	IMyReadPermissionMetadata,
	IMyReadResultMetadata,
	MyReadInputSchema,
	MyReadOutputSchema,
} from './myread/schema.js'
import {
	formatDirectoryContent,
	formatFileContent,
	listDirectoryNames,
	normalizeReadOptions,
	resolveDirectoryPage,
	resolveTextPage,
	toTextLines,
} from './myread/paging.js'
import type { IPermissionObservation } from '@/types/opencode-permission'
import { isOutsideLocation } from '@/util/location'
import { createPermissionAuthorizer } from '@/opencode/permission.js'
import { IMyToolDefinition } from '@/types/types.js'
import { typeOpenCodeToolDefinitionWithCodemode } from '@/opencode/plugints';
import { IOpenCodeToolResult } from '@/types/opencode-tool.js'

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

	const definition = typeOpenCodeToolDefinitionWithCodemode({
		name: EnumMyToolName.MyRead,
		description:
			'Read the contents of a file or directory. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content.',
		options: {
			permission: EnumOpenCodeToolName.Read,
			/** 設計階段定義 codemode 輸出結構；註冊時以 `_disableCodemode` 關閉 */
			codemode: { output: MyReadOutputSchema },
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
			const metadata: IMyReadPermissionMetadata = {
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
			const stats = await stat(absolute).catch((): null => null)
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
			await authorize({ context, action: EnumOpenCodeToolName.Read, resources: [target], metadata })

			/**
			 * 目錄走列舉 (Directory Listing)：排序後以 offset / limit 截取並在還有剩餘時輸出續頁指標 (Next)，
			 * 與內建 read 一樣列出目錄內容而非其檔案內容。
			 */
			if (stats.isDirectory())
			{
				const entries = await readdir(absolute, { withFileTypes: true })
				const names = listDirectoryNames(entries)
				const { start, selected, next } = resolveDirectoryPage(names, options.offset, options.limit)
				return {
					output: selected.map((content, index) => ({ line: start + index, content })),
					content: formatDirectoryContent(target, start, selected, next),
					metadata: {
						count: selected.length,
						offset: start,
						next,
						truncated: next !== undefined,
						oversized: false,
					} satisfies IMyReadResultMetadata,
				} satisfies IOpenCodeToolResult<IMyReadResultMetadata, typeof MyReadOutputSchema>
			}

			const { start, pastEndLines, selected, next, oversized } = resolveTextPage(
				toTextLines(await readFile(absolute, "utf8")),
				options.offset,
				options.limit,
				target,
			)
			return {
				output: selected.map((content, index) => ({ line: start + index, content })),
				content: formatFileContent(target, start, selected, { pastEndLines, next }),
				metadata: {
					count: selected.length,
					offset: start,
					next,
					truncated: next !== undefined || oversized,
					oversized,
				} satisfies IMyReadResultMetadata,
			} satisfies IOpenCodeToolResult<IMyReadResultMetadata, typeof MyReadOutputSchema>
		},
	})

	return { definition, observations }
}
