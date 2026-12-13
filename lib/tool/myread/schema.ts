import { Schema } from 'effect';
import { DEFAULT_READ_LIMIT } from '@/types/opencode-const';
import { ISchemaToType } from '@/types/schema';

/**
 * `myread` 的輸入結構 (Input Schema)：沿用內建 `read` 的參數
 * （`path` / `offset` / `limit`），未包進 `Schema.optional` 的欄位即為必填。
 */
export const MyReadInputSchema = Schema.Struct({
	/** 要讀取的檔案或目錄路徑 (Path)；目錄時列出其內容 */
	path: Schema.String.annotate({ description: "File or directory path to read." }),
	/** 起始行號 (Line Number)；未指定或無效時從第 1 行開始 */
	offset: Schema.optional(
		Schema.Number.annotate({ description: "Line number to start reading from (default: 1)." }),
	),
	/** 單次讀取行數上限 (Read Limit)；未指定或無效時使用內建 read 的預設值 */
	limit: Schema.optional(
		Schema.Number.annotate({ description: `Maximum number of lines to read (default: ${DEFAULT_READ_LIMIT}).` }),
	),
});

/** `myread` 的輸出結構 (Output Schema)：回傳讀取的行 (Line) 與其行號 (Line Number) */
export const MyReadOutputSchema = Schema.Array(
	Schema.Struct({
		line: Schema.Number,
		content: Schema.String,
	}),
);

/** `myread` 工具輸入 (Tool Input) */
export interface IMyReadInput extends ISchemaToType<typeof MyReadInputSchema>
{

}

/**
 * 標準化後的讀取選項 (Normalized Read Options)：`offset` / `limit` 已收斂為有效整數。
 * 欄位由 `IMyReadInput`（源自 `MyReadInputSchema`）衍生，
 * schema 欄位變更時自動反映至此，不另行宣告。
 */
export type INormalizeReadOptions = Readonly<Required<IMyReadInput>>
