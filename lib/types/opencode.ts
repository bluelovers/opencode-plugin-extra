import { Plugin } from "@opencode/plugin"
import { Execute, Tool } from "@opencode/schema/tool"
import { Schema } from "effect"
import { StandardSchemaV1 } from 'effect/StandardSchema'

/**
 * @opencode/plugin/dist/promise/index.d.ts
 *
 * 插件本體 (Plugin)：以 `setup` 方法作為初始化入口。
 */
export type IOpenCodePlugin = Plugin.Plugin
/**
 * @opencode/plugin/dist/promise/index.d.ts
 *
 * 插件上下文 (Plugin Context)：`setup` 收到的參數型別。
 */
export type IOpenCodePluginContext = Parameters<IOpenCodePlugin["setup"]>[0]

/**
 * @opencode/plugin/dist/promise/plugin.d.ts
 *
 * 工具域 (Tool Domain)：插件上下文中的 `tool` 註冊入口，
 * 其 `transform` 鉤子以回呼形式提供工具編輯器 (Tool Editor)。
 */
export type IOpenCodeToolDomain = IOpenCodePluginContext["tool"]

/**
 * @opencode/plugin/dist/promise/tool.d.ts
 *
 * 工具編輯器 (Tool Editor)：`transform` 回呼收到的參數型別，
 * 透過 `add` 註冊工具定義 (Tool Definition)。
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
 * 工具上下文 (Tool Context)：`execute` 執行時收到的上下文型別，即簽名第二個參數。
 */
export type IOpenCodeToolContext = Parameters<IOpenCodeToolDefinition["execute"]>[1]

/**
 * 由值結構 (Value Schema) 解析輸入值的 TypeScript 型別：
 * 先以 `0 extends 1 & S` 偵測 `any` 並原樣放行；
 * Effect `Schema.Codec` 與 `StandardSchemaV1` 皆取其輸出型別 `A`，
 * 其餘結構退回 `unknown`。
 */
type I_InputValue<S> = 0 extends 1 & S ? any : S extends Schema.Codec<infer A, any>
	? A
	: S extends Partial<StandardSchemaV1<any, infer A>> ? A : unknown;

/**
 * 工具執行 (Tool Execute) 簽名：輸入為 `I_InputValue<Input>` 與 `I_InputValue<CMInput>` 的聯集，
 * 輸出為 `Output` 與 `CMOutput` 的聯集；
 * `CMInput` / `CMOutput` 未另行指定時預設取 `Input` / `Output`，
 * 此時等同 `Execute<I_InputValue<Input>, Output>`。
 */
export type IOpenCodeToolExecute<Input extends Tool.ValueSchema<any> = Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = Tool.ValueSchema<any> | undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output> = Execute<I_InputValue<Input> | I_InputValue<CMInput>, Output | CMOutput>

/**
 * 工具定義 (Tool Definition)：由 `Tool.Info` 省略 `execute` 後重新組成，
 * `execute` 輸入經 `I_InputValue` 解析、上下文為 `IOpenCodeToolContext`，
 * 回傳 `Tool.Result<Output | CMOutput>`。
 */
export type I_OpenCodeToolDefinition<Input extends Tool.ValueSchema<any> = Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = Tool.ValueSchema<any> | undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output> =
	Omit<Tool.Info<Input, Output, CMInput, CMOutput>, "execute">
	& {
	readonly execute: (input: I_InputValue<Input>,
		context: IOpenCodeToolContext,
	) => Promise<Tool.Result<Output | CMOutput>>;
};

/**
 * @opencode/schema/dist/tool.d.ts
 *
 * 相較 `Tool.Error` 只收緊一處：`error` 由可省略改為必備，
 * 使拒絕路徑能直接取用內嵌詳情而不必再判斷欄位是否存在。
 */
export type IOpenCodeToolError = Tool.Error & {
	error: Tool.Error["error"] | Schema.optional<Schema.Defect>
}
