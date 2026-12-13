import { ITSPartialRecord, ITSRequiredWith, ITSWriteable, ITSRefineOverrideLooseTypeWithSameKeyOnly, ITSOverwrite } from 'ts-type';
import { I_OpenCodeToolDefinition, IOpenCodeToolDefinition } from '../types/opencode.js';
import { EnumOpenCodeToolName } from '../types/opencode-const.js';
import { Tool } from '@opencode/schema/tool'
import { PLUGIN_NAMESPACE } from '@/types/plugin-const.js';

/**
 * 覆寫函式 (Override Function)：輸入現有定義，回傳取代後的定義。
 */
export type IFnOverrideOpenCodeToolDefinition<T extends IOpenCodeToolDefinition> = (definition: ITSWriteable<T>) => T;

/**
 * 覆寫工具定義 (Tool Definition)：以物件片段合併，或以函式完整替換。
 */
export function overrideOpenCodeToolDefinition(definition: IOpenCodeToolDefinition,
	override: Partial<ITSWriteable<IOpenCodeToolDefinition>> | IFnOverrideOpenCodeToolDefinition<IOpenCodeToolDefinition>,
): IOpenCodeToolDefinition
{
	/**
	 * 函式形式：原定義交由覆寫方處理，回傳值即最終結果
	 */
	if (typeof override === 'function')
	{
		return override(definition);
	}
	/**
	 * 物件形式：`override` 的同名欄位覆蓋原定義
	 */
	return {
		...definition,
		...override,
	};
}

/**
 * 是否取代內建工具選項 (Replace Built-in Tool Option)：
 * `true` 為全部取代，或以內建工具名稱逐項指定。
 */
export type IReplaceBuiltInToolOption = boolean | ITSPartialRecord<EnumOpenCodeToolName, boolean>

/**
 * 內建工具取代判定 (Replace Built-in Tool)：
 * `replace` 為全域 `true`，或逐項設定中該工具為 `true` 時生效；未設定維持內建工具。
 */
export function shouldReplaceBuiltInTool(replace: IReplaceBuiltInToolOption | undefined, toolName: EnumOpenCodeToolName): boolean
{
	return replace === true
		|| (typeof replace === 'object' && replace[toolName] === true)
}

/**
 * 以恆等方式保留型別推導 (Type Inference)：`tool` 原樣回傳，
 * 使 `Input` / `Output` 等泛型由實參推導。
 */
export function typeOpenCodeToolDefinition<Input extends Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output>(tool: I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>): I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>
{
	return tool as any;
}

/**
 * 以恆等方式保留型別推導 (Type Inference)：`tool` 原樣回傳，
 * 使 `Input` / `Output` 等泛型由實參推導。
 *
 * 與 `typeOpenCodeToolDefinition` 的差異在於參數收緊為 `IToolDefinitionWithCodemodeObject`：
 * `options.codemode` 必須為物件形式且必含 `output` 欄位（不可為 `boolean` 或缺項），
 * `permission` 亦限縮為 `EnumOpenCodeToolName`，由編譯期攔下未描述輸出結構的定義。
 */
export function typeOpenCodeToolDefinitionWithCodemode<Input extends Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output>(tool: IToolDefinitionWithCodemodeObject<I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>>): IToolDefinitionWithCodemodeObject<I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>>
{
	return tool as any;
}

/**
 * 停用 CodeMode (Code Mode)：將工具定義的 `options.codemode` 設為 `false` 後原樣回傳。
 *
 * 設計階段先以 `typeOpenCodeToolDefinitionWithCodemode` 定義 codemode 輸出結構；
 * 實際註冊工具時才以本函式關閉 CodeMode——同一份定義原樣保留，
 * 藉此預留未來直接啟用 codemode 模式的機制。
 *
 * OpenCode 內建工具皆為傳統模式 (Traditional Mode)，因此取代內建工具時
 * 必須显式以 `codemode: false` 禁用 CodeMode，行為才與內建一致；
 * 待 https://github.com/anomalyco/opencode/issues/69003 被接受後，
 * 可改由正式機制處理，屆時本函式即可移除。
 */
export function _disableCodemode<T extends IOpenCodeToolDefinition>(definition: ITSWriteable<T>)
{
	(definition.options as ITSWriteable<IToolDefinitionOptions<T>>).codemode = false;
	return definition
}

export type IToolDefinitionOptions<T extends IOpenCodeToolDefinition = IOpenCodeToolDefinition> = T["options"];

export type IToolDefinitionOptionsCodemode<T extends IToolDefinitionOptions> = T["codemode"];

export type IExcludeBooleanObject<T> = Exclude<T, boolean>;

export type IToolDefinitionOptionsCodemodeObject<T extends IToolDefinitionOptions> = T extends { codemode?: infer CM }
	? Exclude<NonNullable<CM>, boolean> extends infer Obj extends object
		? Obj
		: never
	: never;

/**
 * codemode.output 對應 ISearchToolResult 的 output 欄位
 */
export type IToolDefinitionOptionsWithCodemodeObject<T extends IOpenCodeToolDefinition> = Omit<ITSWriteable<IToolDefinitionOptions<T>>, "codemode"> & {
	codemode: ITSRequiredWith<IToolDefinitionOptionsCodemodeObject<IToolDefinitionOptions<T>>, 'output'>
};

export type IToolDefinitionWithCodemodeObject<T extends IOpenCodeToolDefinition> = Omit<ITSWriteable<T>, "options"> & {
	options: ITSOverwrite<IToolDefinitionOptionsWithCodemodeObject<T>, {
		permission: EnumOpenCodeToolName;
	}>;
};

/**
 *
 * @opencode/schema/dist/tool.d.ts
 */
export function typeToolDefinitionOptions<const T extends IOpenCodeToolDefinition>(options: IToolDefinitionOptionsWithCodemodeObject<T>)
{
	options.namespace = PLUGIN_NAMESPACE;
	return options
}
