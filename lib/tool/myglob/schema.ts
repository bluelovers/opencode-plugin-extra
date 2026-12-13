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
	pattern: Schema.Union([
		Schema.String.annotate({ description: "Glob pattern to match files against" }),
		Schema.Array(Schema.String).annotate({
			description: "Glob patterns to match files against; a path matching any pattern is matched.",
		}),
	]),
	exclude: Schema.optional(
		Schema.Union([
			Schema.String.annotate({ description: "Glob pattern to exclude from the results" }),
			Schema.Array(Schema.String).annotate({
				description: "Glob patterns to exclude from the results; a path matching any pattern is excluded.",
			}),
		]),
	),
	path: Schema.optional(
		Schema.String.annotate({ description: "Directory to search. Defaults to the current working directory." }),
	),
	hidden: Schema.optional(
		Schema.Boolean.annotate({ description: "Include hidden files and directories (default: false)." }),
	),
	follow: Schema.optional(
		Schema.Boolean.annotate({ description: "Follow symbolic links (default: false)." }),
	),
	showDirectories: Schema.optional(
		Schema.Boolean.annotate({ description: "Include directories in the results (default: false)." }),
	),
	noShowFiles: Schema.optional(
		Schema.Boolean.annotate({ description: "Exclude files from the results (default: false)." }),
	),
	limit: Schema.optional(
		Schema.Number.annotate({
			description: `Maximum number of matching files to return (default: ${DEFAULT_SEARCH_LIMIT})`,
		}),
	),
	deep: Schema.optional(
		Schema.Number.annotate({
			description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited).",
		}),
	),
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
	/** 要比對的 glob 樣式 (Glob Pattern)；字串或樣式陣列，命中任一項即納入 */
	readonly pattern: string | readonly string[]
	/** 要排除的樣式 (Exclude Pattern)；字串或樣式陣列，命中任一項即不回傳 */
	readonly exclude?: string | readonly string[]
	/** 搜尋起始目錄；未指定時使用目前工作目錄 */
	readonly path?: string
	/** 是否納入點開頭 (Dotfile) 項目；預設不納入 */
	readonly hidden?: boolean
	/** 是否追隨符號連結 (Symbolic Link)；預設不追隨 */
	readonly follow?: boolean
	/** 是否連同目錄 (Directory) 一併回傳；預設僅回傳檔案 */
	readonly showDirectories?: boolean
	/** 是否略過檔案 (File) 不予回傳；預設回傳檔案 */
	readonly noShowFiles?: boolean
	/** 回傳上限；無效值退回預設值 */
	readonly limit?: number
	/** 目錄深度 (Depth) 上限；無效值不設限，交由 fast-glob 採用預設語意 */
	readonly deep?: number
	/** 回傳文字的輸出格式 (Output Format)；未指定時使用結構化報告 (Report) */
	readonly format?: EnumOutputFormat
}

export type INormalizeSearchOptions = ITSRefineOverrideTypeWithSameKeyOnly<IMyGlobInput, {
	pattern: readonly string[]
	exclude: readonly string[]
}>

/** `search` 的搜尋選項 (Search Options)：樣式、過濾與深度收斂為單一具名結構，避免參數列持續增長 */
export interface ISearchOptions extends ITSRequiredWith<INormalizeSearchOptions, "pattern" | "exclude" | "hidden" | "follow" | "showDirectories" | "noShowFiles" | "deep">
{

}
