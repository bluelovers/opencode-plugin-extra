import { Tool } from '@opencode/schema/tool'
import { ISchemaToType } from './schema';
import { Schema } from 'effect'

/**
 * OpenCode 工具結果介面
 *
 * definition.execute() 的回傳值
 */
export interface IOpenCodeToolResult<Metadata extends Record<string, unknown> = Record<string, unknown>, CMOutput extends Tool.ValueSchema<any> = Tool.ValueSchema<any>>
{
	/**
	 * 對應 definition.options.codemode.output
	 */
	output: Extract<CMOutput, Schema.Struct<any> | Schema.Codec<any, any, any, any>>["Type"];
	/**
	 * 對應 definition.output
	 */
	content: string;
	metadata: Metadata;
}
