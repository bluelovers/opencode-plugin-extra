import { type IOpenCodePluginContext, type IOpenCodeToolDefinition } from "../types/opencode.js";
/** 建立 `effective_value` 的工具定義 (Tool Definition)：讀取來源與求值脈絡一律取自傳入的 `ctx` */
export declare const createEffectiveValueTool: (ctx: IOpenCodePluginContext) => IOpenCodeToolDefinition;
