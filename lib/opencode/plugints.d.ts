import { ITSWriteable } from 'ts-type';
import { IOpenCodeToolDefinition } from '../types/opencode.js';
export type IFunction<T> = (definition: ITSWriteable<T>) => T;
export declare function overrideOpenCodeToolDefinition(definition: IOpenCodeToolDefinition, override: Partial<ITSWriteable<IOpenCodeToolDefinition>> | IFunction<IOpenCodeToolDefinition>): IOpenCodeToolDefinition;
