import { IPermissionObservation } from './opencode-permission';
import { IOpenCodeToolDefinition } from './opencode';

/** 工具掛載物 (Tool Mount)：工具定義與其權限評估觀察共用同一份狀態 */
export type IMyToolDefinition<T extends IOpenCodeToolDefinition = IOpenCodeToolDefinition> = {
  definition: T;
  observations: Map<string, IPermissionObservation>;
}
