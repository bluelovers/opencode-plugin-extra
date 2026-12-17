/** 外部目錄授權動作 (External Directory Action)：攔阻搜尋根目錄落在 Location 之外的請求 */
export const OPENCODE_EXTERNAL_DIRECTORY_ACTION = "external_directory"
/** 與內建 glob 一致的預設回傳上限 (Search Limit) */
export const DEFAULT_SEARCH_LIMIT = 100
/**
 * 與內建 `read` 的 `MAX_READ_LINES` 一致：單頁行數上限 (Read Lines)，亦為未指定 `limit` 時的預設值。
 * 名稱沿用 `DEFAULT_READ_LIMIT`（預設值語意），與內建常數名的落差屬刻意保留。
 */
export const DEFAULT_READ_LIMIT = 2000
/** 與內建 `read` 的 `MAX_READ_BYTES` 一致：單頁位元組預算 (Page Byte Budget) */
export const MAX_READ_BYTES = 50 * 1024
/** 與內建 `read` 的 `TAIL_LINES` 一致：負或越界 offset 改讀的尾段行數 (Tail Lines) */
export const TAIL_LINES = 100
/** 與內建 `read` 的 `EXCERPT_CHARS` 一致：超長行僅回傳的摘錄字元數 (Excerpt Chars) */
export const EXCERPT_CHARS = 2000
/**
 * OpenCode 內建工具名稱 (Built-in Tool Name)：my 系列對應的內建工具識別，
 * 取代判定與註冊名稱皆以此為準。
 */
export enum EnumOpenCodeToolName {
	/** 路徑搜尋工具 (Path Search Tool) */
	Glob = "glob",
	/** 檔案讀取工具 (File Read Tool) */
	Read = "read",
	/** 內容搜尋工具 (Content Search Tool) */
	Grep = "grep",
}

export type IOpenCodePermissionActionName = EnumOpenCodeToolName | typeof OPENCODE_EXTERNAL_DIRECTORY_ACTION
