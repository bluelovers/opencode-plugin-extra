/**
 * `mygrep`：與內建 `grep` 同構的內容搜尋工具 (Content Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `grep` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 *
 * 與內建 `grep` 的刻意差異 (Intentional Divergence)：`path` 支援字串或字串陣列 (String Array)，
 * 另提供 `exclude` 排除樣式 (Exclude Pattern)；本套件未相依 ripgrep，
 * 檔案發現交由 `fast-glob`、行比對交由 JavaScript 正規表示式。
 */
import { stat } from "node:fs/promises"
import path from "upath2"
import { OPENCODE_EXTERNAL_DIRECTORY_ACTION, EnumOpenCodeToolName } from "../types/opencode-const.js"
import { EnumMyToolName } from "../types/plugin-const.js"
import {
	type IOpenCodePluginContext,
} from "../types/opencode.js"
import {
	IMyGrepInput,
	IMyGrepPermissionMetadata,
	MyGrepInputSchema,
	MyGrepOutputSchema,
} from './mygrep/schema.js'
import {
	buildGrepResult,
	collectGrepMatches,
	normalizeGrepOptions,
	type IGrepSearchTarget,
} from './mygrep/search.js'
import {
	IGNORE_REASON_DETAIL,
	ignoreReasonOf,
	type IPatternIgnoreVerdict,
} from './myglob/search.js'
import {
	type IPermissionObservation,
} from '@/types/opencode-permission';
import { isOutsideLocation } from '@/util/location';
import { createPermissionAuthorizer } from '@/opencode/permission.js';
import { IMyToolDefinition } from '@/types/types.js'
import {
	typeOpenCodeToolDefinitionWithCodemode,
} from '@/opencode/plugints';

/**
 * 建立 `mygrep` 的工具定義 (Tool Definition) 與其權限評估觀察 (Permission Observation)：
 * 觀察記錄由外層的 `evaluate` 鉤子寫入，工具定義的拒絕說明讀取同一份記錄，
 * 回傳掛載物 (Tool Mount) 讓兩者共用狀態而不必跨模組宣告可變全域。
 */
export const createMyGrepTool = (ctx: IOpenCodePluginContext): IMyToolDefinition =>
{
	/** 逐次呼叫的權限評估觀察 (Permission Observation)，用來指出 ask 是由哪次評估觸發 */
	const observations = new Map<string, IPermissionObservation>()

	/**
	 * 權限評估與拒絕說明共用 `createPermissionAuthorizer`：
	 * 未通過評估時改以指出命中規則的 `Tool.Error` 回報，
	 * 讓模型能據此縮小搜尋範圍而不是盲目重試。
	 */
	const authorize = createPermissionAuthorizer(ctx, observations)

	const definition = typeOpenCodeToolDefinitionWithCodemode({
		name: EnumMyToolName.MyGrep,
		description:
			'Search file contents using regular expression or literal text matching. Use it to locate specific code, symbols, or text patterns, and narrow searches with path, include or exclude.',
		options: {
			permission: EnumOpenCodeToolName.Grep,
			codemode: {
				output: MyGrepOutputSchema,
			},
		},
		input: MyGrepInputSchema,
		output: MyGrepOutputSchema,
		execute: async (raw, context) =>
		{
			const options = normalizeGrepOptions(raw as IMyGrepInput)
			/** 空樣式無從比對，直接報錯而非靜默回傳空結果 */
			if (!options.pattern) throw new Error("Invalid pattern: expected a non-empty string.")

			/**
			 * 逐目標解析路徑狀態 (Path State) 與忽略判定 (Ignore Verdict)：
			 * 不存在即中止；被忽略者不參與搜尋但保留回報，
			 * 使多目標 (Multi Path) 搜尋在部分目標無效時仍能回傳其餘結果。
			 */
			const targets: IGrepSearchTarget[] = []
			const labels: string[] = []
			const ignored: IPatternIgnoreVerdict[] = []
			for (const label of options.path)
			{
				const root = path.resolve(ctx.location.directory, label)
				const stats = await stat(root).catch((): null => null)
				if (!stats) throw new Error(`Search path does not exist: ${label}`)
				const reason = ignoreReasonOf(ctx.location.directory, root, root, false, options.exclude)
				if (reason) ignored.push({ pattern: label, reason, label })
				else
				{
					targets.push({ root, isFile: !stats.isDirectory() })
					labels.push(label)
				}
			}
			/** 全部被忽略時無從搜尋，直接報錯而非靜默回傳空結果（與 myglob 同式） */
			if (targets.length === 0 && ignored.length > 0)
			{
				const first = ignored[0]
				throw new Error(`Search path is ignored: ${first.label} (${IGNORE_REASON_DETAIL[first.reason]})`)
			}

			const metadata: IMyGrepPermissionMetadata = {
				path: options.path,
				limit: options.limit,
			}

			/**
			 * 兩道閘門與內建工具同序：
			 * 先逐目標確認外部目錄可搜尋，
			 * 最後才以 `grep` 動作評估搜尋目標。
			 */
			for (const target of targets)
			{
				if (isOutsideLocation(target.root, ctx.location.directory))
				{
					await authorize({
						context,
						action: OPENCODE_EXTERNAL_DIRECTORY_ACTION,
						resources: [target.root.split(path.sep).join("/")],
						metadata,
					})
				}
			}
			await authorize({ context, action: EnumOpenCodeToolName.Grep, resources: labels, save: ["*"], metadata })

			const collection = await collectGrepMatches(targets, options)
			return buildGrepResult(ctx.location.directory, collection, ignored)
		},
	})

	return { definition, observations }
}
