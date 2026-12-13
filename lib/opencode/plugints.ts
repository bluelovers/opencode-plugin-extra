import { ITSWriteable } from 'ts-type';
import { I_OpenCodeToolDefinition, IOpenCodeToolDefinition } from '../types/opencode.js';
import { Tool } from '@opencode/schema/tool'

/**
 * 覆寫函式 (Override Function)：輸入現有定義，回傳取代後的定義。
 */
export type IFnOverrideOpenCodeToolDefinition<T> = (definition: ITSWriteable<T>) => T;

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
 * 以恆等方式保留型別推導 (Type Inference)：`tool` 原樣回傳，
 * 使 `Input` / `Output` 等泛型由實參推導。
 */
export function typeOpenCodeToolDefinition<Input extends Tool.ValueSchema<any>, Output extends Tool.ValueSchema<any> | undefined = undefined, CMInput extends Tool.ValueSchema<any> = Input, CMOutput extends Tool.ValueSchema<any> | undefined = Output>(tool: I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>): I_OpenCodeToolDefinition<Input, Output, CMInput, CMOutput>
{
	return tool;
}
