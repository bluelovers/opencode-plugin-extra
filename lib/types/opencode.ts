import { Agent, Plugin } from "@opencode/plugin"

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
