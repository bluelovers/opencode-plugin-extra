/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import fastGlob, { type Entry, type Options as IFastGlobOptions } from "fast-glob"
import { stat } from "node:fs/promises"
import path from "upath2"
import { OPENCODE_EXTERNAL_DIRECTORY_ACTION, EnumOpenCodeToolName } from "../types/opencode-const.js"
import { EnumMyToolName } from "../types/plugin-const.js"
import {
	type IOpenCodePluginContext,
} from "../types/opencode.js"
import {
	IMyGlobInput,
	IMyGlobPermissionMetadata,
	INormalizeSearchOptions,
	MyGlobInputSchema,
	MyGlobOutputSchema,
} from './myglob/schema.js'
import {
	resolveSearchPatterns,
	assertSearchable,
	assertSearchablePatterns,
	buildSearchResult,
	collectSearchEntries,
	IGNORE_PATTERN_HIDDEN,
	IGNORE_PATTERN_VCS,
	normalizeSearchOptions,
	SearchToolResultOutputSchema,
} from './myglob/search.js'
import {
	type IPermissionObservation,
} from '@/types/opencode-permission';
import { isOutsideLocation } from '@/util/location';
import { createPermissionAuthorizer } from '@/opencode/permission.js';
import { IMyToolDefinition } from '@/types/types.js'
import {
	typeOpenCodeToolDefinition,
	typeOpenCodeToolDefinitionWithCodemode,
	typeToolDefinitionOptions
} from '@/opencode/plugints';

/**
 * 以 `fast-glob` 的 `globStream` 搜尋 root 下符合樣式的絕對路徑 (Absolute Path)，
 * 逐項以非同步生成器 (Async Generator) 吐出串流結果：
 * 樣式解析（大括號展開、字元類別）交由套件處理，`hidden` 對應 `dot` 與點路徑負向樣式，
 * `follow` 對應 `followSymbolicLinks`，無權讀取的分支由 `suppressErrors` 略過而不中斷整次搜尋。
 *
 * `objectMode: true` 使串流以物件模式 (Object Mode) 回傳 `Entry`，
 * 取其中的 `path` 作為絕對路徑；上限與截斷 (Truncated) 判定交由呼叫端在收斂結果後處理。
 *
 * 排除規則與內建 glob 的 ripgrep 參數對齊：`.git` 目錄一律排除；
 * 未指定 `hidden` 時另以明確負向樣式排除點路徑 (Dot Path)，
 * 使顯式以點開頭的正向樣式不會覆寫隱藏檔過濾，並在套用上限前先縮小結果集。
 * 呼叫端的排除樣式 (Exclude Pattern) 追加在固定規則之後，命中任一項即不回傳。
 *
 * `deep` 對應 `fast-glob` 的同名選項，限制相對起始目錄的目錄層級 (Depth)；未指定時不設限。
 *
 * 樣式本身無效時由 `fast-glob` 拋出，轉為與內建 glob 相同的可修正訊息。
 */
export async function* search(root: string, options: INormalizeSearchOptions): AsyncGenerator<Entry>
{
	const { pattern, exclude, hidden, follow, deep } = options
	try
	{
		let opts: IFastGlobOptions = {
			cwd: root,
			absolute: true,
			dot: hidden,
			followSymbolicLinks: follow,
			suppressErrors: true,
			objectMode: true,
			ignore: [
				IGNORE_PATTERN_VCS,
				...(hidden ? [] : [IGNORE_PATTERN_HIDDEN]),
				...exclude,
			],
			unique: true,
			markDirectories: true,
		}

		if (typeof deep === 'number')
		{
			opts.deep = deep
		}

		if (options.noShowFiles && options.showDirectories)
		{
			opts.onlyDirectories = true;
		}
		else if (!options.noShowFiles && !options.showDirectories)
		{
			opts.onlyFiles = true;
		}

		/**
		 * fast-glob 的 globStream 型別未依 `objectMode` 收窄項目型別（仍標為 `string | Buffer`），
		 * 物件模式 (Object Mode) 實際吐出的是帶 `path` 的 `Entry`，故以結構型別轉型後取路徑。
		 */
		const stream = fastGlob.globStream(pattern as string[], opts) as AsyncIterable<Entry>

		for await (const entry of stream) yield entry
	}
	catch (error)
	{
		throw new Error(`Invalid glob in pattern ${pattern.join(", ")}: ${String(error)}`)
	}
}

/**
 * 建立 `myglob` 的工具定義 (Tool Definition) 與其權限評估觀察 (Permission Observation)：
 * 觀察記錄由外層的 `evaluate` 鉤子寫入，工具定義的拒絕說明讀取同一份記錄，
 * 回傳掛載物 (Tool Mount) 讓兩者共用狀態而不必跨模組宣告可變全域。
 */
export const createMyGlobTool = (ctx: IOpenCodePluginContext): IMyToolDefinition =>
{
	/** 逐次呼叫的權限評估觀察 (Permission Observation)，用來指出 ask 是由哪次評估觸發 */
	const observations = new Map<string, IPermissionObservation>()

	/**
	 * 權限評估與拒絕說明共用 `createPermissionAuthorizer`：
	 * 未通過評估時改以指出命中規則的 `Tool.Error` 回報，
	 * 讓模型能據此縮小搜尋範圍而不是盲目重試。
	 */
	const authorize = createPermissionAuthorizer(ctx, observations)

	/**
	 * packages/core/src/tool/plugin/glob.ts
	 * packages/core/src/ripgrep.ts
	 * packages/cli/script/ripgrep.ts
	 */
	const definition = typeOpenCodeToolDefinitionWithCodemode({
		name: EnumMyToolName.MyGlob,
		description:
			'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). Pass an array to combine several patterns in one call instead of running twice (e.g. ["**/*.{test,spec}.{ts,js,mts,mjs}", "**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}"] matches test files by name and by location). Narrow results with exclude (e.g. "**/*.d.ts", "dist"). ',
		options: {
			permission: EnumOpenCodeToolName.Glob,
			codemode: {
				output: SearchToolResultOutputSchema,
			},
		},
		input: MyGlobInputSchema,
		output: MyGlobOutputSchema,
		execute: async (raw, context) =>
		{
			const options = normalizeSearchOptions(raw as IMyGlobInput)
			const searchPath = options.path
			assertSearchablePatterns(options.pattern)

			const root = path.resolve(ctx.location.directory, searchPath)
			/**
			 * 區分路徑狀態 (Path State) 與無結果 (No Result)：
			 * 不存在、存在但非目錄各自拋出獨立訊息，
			 * 讓模型能辨識是路徑錯誤還是樣式無符合項目，而不會導向同一則錯誤。
			 */
			const stats = await stat(root).catch((): null => null)
			if (!stats) throw new Error(`Search path does not exist: ${searchPath}`)
			if (!stats.isDirectory()) throw new Error(`Search path is not a directory: ${searchPath}`)

			/** 搜尋根目錄必須可搜尋：根被忽略時任何樣式都無法產生結果 */
			assertSearchable(ctx.location.directory, root, root, searchPath, options.hidden, options.exclude)
			/**
			 * 樣式同時含合法與被忽略路徑時仍允許搜尋：
			 * 保留可搜尋樣式繼續執行，被忽略清單交由結果標示其無效；
			 * 全部被忽略時由 resolveSearchPatterns 直接拋錯。
			 */
			const { searchable, ignored } = resolveSearchPatterns(
				ctx.location.directory,
				root,
				searchPath,
				options.pattern,
				options.hidden,
				options.exclude,
			)
			const resources = [...searchable, searchPath]
			const metadata: IMyGlobPermissionMetadata = {
				root: searchPath,
				path: options.path,
				hidden: options.hidden,
				follow: options.follow,
				limit: options.limit,
			}

			/**
			 * 兩道閘門與內建 glob 同序：
			 * 先確認根目錄可搜尋，再依需要授權外部目錄，
			 * 最後才以 `glob` 動作評估 pattern 與路徑。
			 */
			if (isOutsideLocation(root, ctx.location.directory))
			{
				await authorize({
					context,
					action: OPENCODE_EXTERNAL_DIRECTORY_ACTION,
					resources: [root.split(path.sep).join("/")],
					metadata,
				})
			}
			await authorize({ context, action: EnumOpenCodeToolName.Glob, resources, save: ["*"], metadata })

			const collection = await collectSearchEntries(search(root, { ...options, pattern: searchable }), options.limit)
			return buildSearchResult(ctx.location.directory, root, collection, options.format, ignored)
		},
	})

	return { definition, observations }
}
