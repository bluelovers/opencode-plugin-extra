import { ITSPartialRecord, ITSWriteable } from 'ts-type';
import { I_OpenCodeToolDefinition, IOpenCodeToolDefinition } from '../types/opencode.js';
import { EnumOpenCodeToolName } from '../types/opencode-const.js';
import { Tool } from '@opencode/schema/tool'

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
	return tool;
}

/**
 * 停用 CodeMode (Code Mode)：將工具定義的 `options.codemode` 設為 `false` 後原樣回傳。
 *
 * OpenCode 內建工具皆為傳統模式 (Traditional Mode)，因此取代內建工具時
 * 必須显式以 `codemode: false` 禁用 CodeMode，行為才與內建一致；
 * 待 https://github.com/anomalyco/opencode/issues/69003 被接受後，
 * 可改由正式機制處理，屆時本函式即可移除。
 */
export function _disableCodemode<T extends IOpenCodeToolDefinition>(definition: ITSWriteable<T>)
{
	(definition.options as ITSWriteable<IOpenCodeToolDefinition["options"]>).codemode = false;
	return definition
}
