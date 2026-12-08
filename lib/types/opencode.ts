import { Agent, Plugin } from "@opencode/plugin"
import { Tool } from "@opencode/schema/tool"
import { Effect, JsonSchema, Schema } from "effect";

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
 * @opencode/schema/dist/tool.d.ts
 */
export type IOpenCodeToolError = Tool.Error & {
	_tag?: "Tool.Error"
	error: Tool.Error["error"] | Schema.optional<Schema.Defect>
}
