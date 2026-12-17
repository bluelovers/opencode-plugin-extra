import { EnumOpenCodeToolName } from "./opencode-const.js"

/** 插件識別 (Plugin ID)：插件載入與設定層使用的名稱 */
export const PLUGIN_ID = "opc-arise"
/**
 * my 系列工具名稱 (My Tool Name)：註冊給 agent 呼叫的工具識別，
 * 與插件識別各自獨立維護。
 */
export enum EnumMyToolName {
	/** 路徑搜尋工具 (Path Search Tool)：與內建 `glob` 同構 */
	MyGlob = "myglob",
	/** 檔案讀取工具 (File Read Tool)：與內建 `read` 同構 */
	MyRead = "myread",
	/** 內容搜尋工具 (Content Search Tool)：與內建 `grep` 同構 */
	MyGrep = "mygrep",
}
/**
 * my 系列與內建工具對應表 (Tool Mapping)：
 * 取代內建工具時，以 my 名稱查得應註冊的內建名稱。
 */
export const MY_TOOL_TO_BUILTIN = {
	[EnumMyToolName.MyGlob]: EnumOpenCodeToolName.Glob,
	[EnumMyToolName.MyRead]: EnumOpenCodeToolName.Read,
	[EnumMyToolName.MyGrep]: EnumOpenCodeToolName.Grep,
} as const satisfies Record<EnumMyToolName, EnumOpenCodeToolName>

export const PLUGIN_NAMESPACE = "arise"
