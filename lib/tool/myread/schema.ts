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
	/** 起始行號 (Line Number)；未指定或無效值時從第 1 行開始，負值與內建 read 一致改讀尾段 (Tail) */
	offset: Schema.optional(
		Schema.Number.annotate({ description: "Line number to start reading from (default: 1)." }),
	),
	/** 單次讀取行數上限 (Read Limit)；未指定或無效值時使用內建 read 的預設值，0 值與內建 read 一致拒絕 */
	limit: Schema.optional(
		Schema.Number.annotate({ description: `Maximum number of lines to read (defaults to and capped at ${DEFAULT_READ_LIMIT}).` }),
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
export type INormalizeReadOptions = Required<IMyReadInput>

/**
 * `myread` 的權限評估中繼資料 (Permission Metadata)：
 * 提供權限規則判定與拒絕說明所需的讀取上下文。
 */
export type IMyReadPermissionMetadata = {
	/** 要讀取的檔案或目錄路徑 (Path) */
	path: string
	/** 請求的起始行號 (Offset) */
	offset: number
	/** 單次讀取行數上限 (Limit) */
	limit: number
}

/**
 * `myread` 的結果中繼資料 (Result Metadata)：
 * 本頁範圍、續頁狀態與超長行標記，檔案頁與目錄頁共用同一契約。
 */
export type IMyReadResultMetadata = {
	/** 本頁收錄的行／條目數 (Count) */
	count: number
	/** 本頁實際起始行／條目序號 (1-based)，尾段讀取時不等於請求的 offset */
	offset: number
	/** 下一頁起始序號；讀到結尾時為 `undefined` */
	next: number | undefined
	/** 頁面被截斷（存在續頁）或含超長行摘錄 (Excerpt) */
	truncated: boolean
	/** 本頁以超長行摘錄代替整行；目錄頁 (Directory Page) 恆為 `false` */
	oversized: boolean
}
