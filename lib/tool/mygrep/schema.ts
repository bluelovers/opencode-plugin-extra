import { DEFAULT_SEARCH_LIMIT } from '@/types/opencode-const';
import { Schema } from 'effect';
import { ITSRefineOverrideTypeWithSameKeyOnly } from 'ts-type';
import { ISchemaToType } from '@/types/schema';

/**
 * `mygrep` 的輸入結構 (Input Schema)：
 * 與內建 `grep` 同參數，另以 `path` 支援字串或字串陣列 (String Array)、
 * 新增 `exclude` 排除樣式 (Exclude Pattern)。
 * 未包進 `Schema.optional` 的欄位即為必填，其餘欄位缺席時依各自的預設語意搜尋。
 * 描述 (Description) 以 `annotate` 掛在欄位自身的 schema 上，供工具層轉為欄位說明。
 */
export const MyGrepInputSchema = Schema.Struct({
	/** 比對樣式 (Match Pattern)；正規表示式，`literal` 時為逐字文字 */
	pattern: Schema.String.annotate({ description: "Regular expression or literal text matching" }),
	/** 搜尋目標；字串或路徑陣列，逐項目錄或檔案搜尋，未指定時使用目前工作目錄 */
	path: Schema.optional(
		Schema.Union([
			Schema.String.annotate({ description: "File or directory path to search. Defaults to the current working directory." }),
			Schema.Array(Schema.String).annotate({
				description: "File or directory paths to search; each path is searched independently.",
			}),
		]),
	),
	/** 檔案篩選樣式 (Include Pattern)；命中者才納入比對 */
	include: Schema.optional(
		Schema.String.annotate({ description: "Glob pattern to filter files (e.g. \"*.ts\" or \"*.{ts,tsx}\")." }),
	),
	/** 排除樣式 (Exclude Pattern)；字串或樣式陣列，命中任一項即不回傳 */
	exclude: Schema.optional(
		Schema.Union([
			Schema.String.annotate({ description: "Glob pattern to exclude from the results (e.g. \"*.d.ts\" skips declaration files at any depth; \"dist\" skips the top-level directory and its contents; \"**/dist/**\" skips directories named dist anywhere)." }),
			Schema.Array(Schema.String).annotate({
				description: "Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. [\"*.d.ts\", \"dist\"]).",
			}),
		]),
	),
	/** 是否以逐字文字 (Literal Text) 比對；預設為正規表示式 */
	literal: Schema.optional(
		Schema.Boolean.annotate({ description: "Treat pattern as exact text instead of a regular expression (default: false)." }),
	),
	/** 是否區分大小寫 (Case Sensitive)；預設區分 */
	caseSensitive: Schema.optional(
		Schema.Boolean.annotate({ description: "Case-sensitive matching (default: true)." }),
	),
	/** 回傳上限（匹配行數）；無效值退回預設值 */
	limit: Schema.optional(
		Schema.Number.annotate({
			description: `Maximum number of matching lines to return (default: ${DEFAULT_SEARCH_LIMIT})`,
		}),
	),
});

/** `mygrep` 的輸出結構 (Output Schema)：以 Location 相對正斜路徑回傳命中行 */
export const MyGrepOutputSchema = Schema.Array(Schema.Struct({
	path: Schema.String,
	line: Schema.Number,
	text: Schema.String,
}))

/** `mygrep` 工具輸入 (Tool Input) */
export interface IMyGrepInput extends ISchemaToType<typeof MyGrepInputSchema>
{

}

export type INormalizeGrepOptions = ITSRefineOverrideTypeWithSameKeyOnly<IMyGrepInput, {
	path: readonly string[]
	exclude: readonly string[]
}>

/**
 * `mygrep` 的權限評估中繼資料 (Permission Metadata)：
 * 提供權限規則判定與拒絕說明所需的搜尋上下文。
 */
export type IMyGrepPermissionMetadata = {
	/** 呼叫端提供的搜尋目標 (Search Path) 清單 */
	path: readonly string[]
	/** 回傳上限 (Limit) */
	limit: number
}
