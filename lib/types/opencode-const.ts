/** 權限動作 (Permission Action)：沿用內建 glob 的 action，使規則集完全共用 */
export const OPENCODE_GLOB_ACTION = "glob"
/** 外部目錄授權動作 (External Directory Action)：攔阻搜尋根目錄落在 Location 之外的請求 */
export const OPENCODE_EXTERNAL_DIRECTORY_ACTION = "external_directory"
/** 與內建 glob 一致的預設回傳上限 (Search Limit) */
export const DEFAULT_SEARCH_LIMIT = 100
/** 權限動作 (Permission Action)：沿用內建 `read` 的 action，使規則集完全共用 */
export const OPENCODE_READ_ACTION = "read"
/** 與內建 `read` 一致的單次預設讀取行數 (Read Lines) */
export const DEFAULT_READ_LIMIT = 660
