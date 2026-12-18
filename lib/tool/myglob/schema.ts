import { EnumOutputFormat } from '@/output-format';
import { DEFAULT_SEARCH_LIMIT } from '@/types/opencode-const';
import { Schema } from 'effect';
import { ITSRefineOverrideTypeWithSameKeyOnly, ITSRequiredWith } from 'ts-type';
import { ISchemaToType } from '@/types/schema';

/**
 * `myglob` 的輸入結構 (Input Schema)：
 * 未包進 `Schema.optional` 的欄位即為必填，其餘欄位缺席時依各自的預設語意搜尋。
 * 描述 (Description) 以 `annotate` 掛在欄位自身的 schema 上，供工具層轉為欄位說明。
 */
export const MyGlobInputSchema = Schema.Struct({
	/** 要比對的 glob 樣式 (Glob Pattern)；字串或樣式陣列，命中任一項即納入 */
	pattern: Schema.Union([
		Schema.String.annotate({ description: "Glob pattern to match files against" }),
		Schema.Array(Schema.String).annotate({
			description: "Glob patterns to match files against; a path matching any pattern is matched, so several patterns can be combined in one call instead of running twice (e.g. [\"**/*.{test,spec}.{ts,js,mts,mjs}\", \"**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}\"] finds test files by name and by location).",
		}),
	]),
	/** 要排除的樣式 (Exclude Pattern)；字串或樣式陣列，命中任一項即不回傳 */
	exclude: Schema.optional(
		Schema.Union([
			Schema.String.annotate({ description: "Glob pattern to exclude from the results (e.g. \"**/*.d.ts\" skips declaration files at any depth; \"dist\" skips the top-level directory and its contents; \"**/dist/**\" skips directories named dist anywhere)." }),
			Schema.Array(Schema.String).annotate({
				description: "Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. [\"**/*.d.ts\", \"dist\"]).",
			}),
		]),
	),
	/** 搜尋起始目錄；未指定時使用目前工作目錄 */
	path: Schema.optional(
		Schema.String.annotate({ description: "Directory to search. Defaults to the current working directory." }),
	),
	/** 是否納入點開頭 (Dotfile) 項目；預設不納入 */
	hidden: Schema.optional(
		Schema.Boolean.annotate({ description: "Include hidden files and directories (default: false)." }),
	),
	/** 是否追隨符號連結 (Symbolic Link)；預設不追隨 */
	follow: Schema.optional(
		Schema.Boolean.annotate({ description: "Follow symbolic links (default: false)." }),
	),
	/** 是否連同目錄 (Directory) 一併回傳；預設僅回傳檔案 */
	showDirectories: Schema.optional(
		Schema.Boolean.annotate({ description: "Include directories in the results (default: false)." }),
	),
	/** 是否略過檔案 (File) 不予回傳；預設回傳檔案 */
	noShowFiles: Schema.optional(
		Schema.Boolean.annotate({ description: "Exclude files from the results (default: false)." }),
	),
	/** 回傳上限；無效值退回預設值 */
	limit: Schema.optional(
		Schema.Number.annotate({
			description: `Maximum number of matching files to return (default: ${DEFAULT_SEARCH_LIMIT})`,
		}),
	),
	/** 目錄深度 (Depth) 上限；無效值不設限，交由 fast-glob 採用預設語意 */
	deep: Schema.optional(
		Schema.Number.annotate({
			description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited).",
		}),
	),
	/** 回傳文字的輸出格式 (Output Format)；未指定時使用結構化報告 (Report) */
	format: Schema.optional(
		Schema.Literals([EnumOutputFormat.REPORT, EnumOutputFormat.LIST]).annotate({
			description: `Result text format: "${EnumOutputFormat.REPORT}" (search directory, separator, relative paths, total; default) or "${EnumOutputFormat.LIST}" (absolute paths, one per line).`,
		}),
	),
});

/** `myglob` 的輸出結構 (Output Schema)：以相對 Location 的正斜路徑回傳符合項目 */
export const MyGlobOutputSchema = Schema.Array(Schema.Struct({ path: Schema.String }))

/** `myglob` 工具輸入 (Tool Input) */
export interface IMyGlobInput extends ISchemaToType<typeof MyGlobInputSchema>
{

}

export type INormalizeSearchOptions = ITSRefineOverrideTypeWithSameKeyOnly<IMyGlobInput, {
	pattern: readonly string[]
	exclude: readonly string[]
}>

/**
 * `myglob` 的權限評估中繼資料 (Permission Metadata)：
 * 提供權限規則判定與拒絕說明所需的搜尋上下文。
 */
export type IMyGlobPermissionMetadata = {
	/** 已解析的搜尋根目錄 (Search Root) */
	root: string
	/** 呼叫端提供的搜尋路徑 (Search Path) */
	path: string
	/** 是否搜尋點開頭 (Dot Path) 項目 */
	hidden: boolean
	/** 是否追隨符號連結 (Symbolic Link) */
	follow: boolean
	/** 回傳上限 (Limit) */
	limit: number
}
