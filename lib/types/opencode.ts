import { Plugin } from "@opencode/plugin"
import { Tool } from "@opencode/schema/tool"
import { Schema } from "effect"

/**
 * @opencode/plugin/dist/promise/index.d.ts
 */
export type IOpenCodePlugin = Plugin.Plugin
/**
 * @opencode/plugin/dist/promise/index.d.ts
 */
export type IOpenCodePluginContext = Parameters<IOpenCodePlugin["setup"]>[0]

/**
 * @opencode/plugin/dist/promise/plugin.d.ts
 */
export type IOpenCodeToolDomain = IOpenCodePluginContext["tool"]

/**
 * @opencode/plugin/dist/promise/tool.d.ts
 */
export type IOpenCodeToolEditor = Parameters<Parameters<IOpenCodeToolDomain["transform"]>[0]>[0]

/**
 * @opencode/plugin/dist/promise/tool.d.ts
 *
 * 工具定義 (Tool Definition)：`editor.add` 所接受的結構，
 * 供工具實作以具名型別宣告後回傳，保留 `execute` 參數的脈絡型別推斷。
 */
export type IOpenCodeToolDefinition = Parameters<IOpenCodeToolEditor["add"]>[0]

/**
 * @opencode/schema/dist/tool.d.ts
 *
 * 相較 `Tool.Error` 只收緊一處：`error` 由可省略改為必備，
 * 使拒絕路徑能直接取用內嵌詳情而不必再判斷欄位是否存在。
 */
export type IOpenCodeToolError = Tool.Error & {
	error: Tool.Error["error"] | Schema.optional<Schema.Defect>
}
