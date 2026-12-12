/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { Plugin } from '@opencode/plugin';
/** 內建工具名稱 (Built-in Tool Name)：`replace` 命中時以此名稱註冊，覆蓋同名內建工具 */
declare const BUILTIN_TOOL_NAME_GLOB: "glob";
/**
 * 插件設定 (Plugin Options)：`ctx.options` 內建為寬鬆的 Record，
 * 以本介面收斂設定鍵的型別，供插件內部安全讀取。
 */
export interface IPluginExtraOptions {
    disable?: boolean;
    /**
     * 是否取代內建工具 (Built-in Tool)：
     * `true` 全部取代，或以工具名稱逐項指定（如 `{ glob: true }`）；未設定時維持內建工具。
     */
    replaceBuiltInTool?: boolean | {
        [toolName in typeof BUILTIN_TOOL_NAME_GLOB]?: boolean;
    };
}
declare const _default: Plugin.Plugin;
export default _default;
