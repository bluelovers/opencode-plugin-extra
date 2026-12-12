import { Plugin } from "@opencode/plugin";
import { Execute, Tool } from "@opencode/schema/tool";
import { Schema } from "effect";
import { StandardSchemaV1 } from 'effect/StandardSchema';
/**
 * @opencode/plugin/dist/promise/index.d.ts
 */
export type IOpenCodePlugin = Plugin.Plugin;
/**
 * @opencode/plugin/dist/promise/index.d.ts
 */
export type IOpenCodePluginContext = Parameters<IOpenCodePlugin["setup"]>[0];
/**
 * @opencode/plugin/dist/promise/plugin.d.ts
 */
export type IOpenCodeToolDomain = IOpenCodePluginContext["tool"];
/**
 * @opencode/plugin/dist/promise/tool.d.ts
 */
export type IOpenCodeToolEditor = Parameters<Parameters<IOpenCodeToolDomain["transform"]>[0]>[0];
/**
 * @opencode/plugin/dist/promise/tool.d.ts
 *
 * 工具定義 (Tool Definition)：`editor.add` 所接受的結構，
 * 供工具實作以具名型別宣告後回傳，保留 `execute` 參數的脈絡型別推斷。
 */
export type IOpenCodeToolDefinition = Parameters<IOpenCodeToolEditor["add"]>[0];
export type IOpenCodeToolContext = Parameters<IOpenCodeToolDefinition["execute"]>[1];
type I_InputValue<S> = 0 extends 1 & S ? any : S extends Schema.Codec<infer A, any> ? A : S extends Partial<StandardSchemaV1<any, infer A>> ? A : unknown;
export type IOpenCodeToolExecute<Input extends Tool.ValueSchema<any> = Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = Tool.ValueSchema<any> | undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output> = Execute<I_InputValue<Input> | I_InputValue<CMInput>, Output | CMOutput>;
export type I_OpenCodeToolDefinition<Input extends Tool.ValueSchema<any> = Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = Tool.ValueSchema<any> | undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output> = Omit<Tool.Info<Input, Output, CMInput, CMOutput>, "execute"> & {
    readonly execute: (input: I_InputValue<Input>, context: IOpenCodeToolContext) => Promise<Tool.Result<Output | CMOutput>>;
};
export declare function typeOpenCodeToolDefinition<Input extends Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output>(tool: I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>): I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>;
/**
 * @opencode/schema/dist/tool.d.ts
 *
 * 相較 `Tool.Error` 只收緊一處：`error` 由可省略改為必備，
 * 使拒絕路徑能直接取用內嵌詳情而不必再判斷欄位是否存在。
 */
export type IOpenCodeToolError = Tool.Error & {
    error: Tool.Error["error"] | Schema.optional<Schema.Defect>;
};
export {};
