import { type IOpenCodePluginContext, type IOpenCodeToolDefinition } from "../types/opencode.js";
/** 權限評估觀察 (Permission Observation)：記錄某次呼叫的評估效果，用以指出 ask 由哪次評估觸發 */
export interface IPermissionObservation {
    /** 評估效果 (Effect)：權限系統回報的原始值 */
    readonly effect: string;
}
/** `myglob` 工具掛載物 (Tool Mount)：工具定義與其權限評估觀察共用同一份狀態 */
export interface IMyGlobTool {
    /** `myglob` 工具定義 (Tool Definition)；交由 `editor.add` 掛載 */
    readonly definition: IOpenCodeToolDefinition;
    /** 逐次呼叫的權限評估觀察 (Permission Observation)，由 `evaluate` 鉤子寫入 */
    readonly observations: Map<string, IPermissionObservation>;
}
/**
 * 建立 `myglob` 的工具定義 (Tool Definition) 與其權限評估觀察 (Permission Observation)：
 * 觀察記錄由外層的 `evaluate` 鉤子寫入，工具定義的拒絕說明讀取同一份記錄，
 * 回傳掛載物 (Tool Mount) 讓兩者共用狀態而不必跨模組宣告可變全域。
 */
export declare const createMyGlobTool: (ctx: IOpenCodePluginContext) => IMyGlobTool;
