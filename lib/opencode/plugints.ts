import { ITSWriteable } from 'ts-type';
import { IOpenCodeToolDefinition } from '../types/opencode.js';
import { Tool } from '@opencode/schema/tool'

export type IFunction<T> = (definition: ITSWriteable<T>) => T;

export function overrideOpenCodeToolDefinition(definition: IOpenCodeToolDefinition,
	override: Partial<ITSWriteable<IOpenCodeToolDefinition>> | IFunction<IOpenCodeToolDefinition>,
): IOpenCodeToolDefinition
{
	if (typeof override === 'function')
	{
		return override(definition);
	}
	return {
		...definition,
		...override,
	};
}
