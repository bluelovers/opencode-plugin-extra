/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { Plugin } from '@opencode/plugin';
import { createMyGlobTool } from './lib/tool/myglob.js';
import { OPENCODE_EXTERNAL_DIRECTORY_ACTION, OPENCODE_GLOB_ACTION } from './lib/types/opencode-const.js';
import { PLUGIN_ID, PLUGIN_NAMESPACE } from './lib/types/plugin-const.js';
import { createEffectiveValueTool } from './lib/tool/effective-value.js';
import { overrideOpenCodeToolDefinition } from './lib/opencode/plugints.js';
/** 內建工具名稱 (Built-in Tool Name)：`replace` 命中時以此名稱註冊，覆蓋同名內建工具 */
const BUILTIN_TOOL_NAME_GLOB = 'glob';
export default Plugin.define({
    id: PLUGIN_ID,
    async setup(ctx) {
        var _a;
        /** 插件設定 (Plugin Options)：`ctx.options` 為寬鬆 Record，轉型為已收斂的設定型別後讀取 */
        const pluginOptions = ((_a = ctx.options) !== null && _a !== void 0 ? _a : {});
        if (pluginOptions.disable) {
            return async () => void 0;
        }
        /** 工具定義與其權限評估觀察 (Permission Observation) 同批建立，兩者共用同一份記錄 */
        const { definition, observations } = createMyGlobTool(ctx);
        /** 觀察某次呼叫的權限評估效果，用來指出 ask 是由哪次評估觸發 */
        const evaluate = await ctx.permission.hook('evaluate', (event) => {
            if (event.action !== OPENCODE_GLOB_ACTION && event.action !== OPENCODE_EXTERNAL_DIRECTORY_ACTION)
                return;
            if (!event.source || event.source.type !== 'tool')
                return;
            observations.set(String(event.source.id), { effect: event.effect });
        });
        const replaceOption = pluginOptions.replaceBuiltInTool;
        /**
         * 內建 `glob` 的取代判定：`replace` 為全域 `true`，或逐項設定中 `glob` 為 `true` 時生效。
         * 命中時以內建名稱註冊同一定義，未命中則維持 `myglob` 名稱與內建工具並存。
         */
        const replaceBuiltInGlob = replaceOption === true
            || (typeof replaceOption === 'object' && replaceOption[BUILTIN_TOOL_NAME_GLOB] === true);
        const tool = await ctx.tool.transform((editor) => {
            editor.namespace({
                name: PLUGIN_NAMESPACE,
                description: 'Arise namespace',
            });
            editor.add(definition);
            if (replaceBuiltInGlob) {
                editor.add(overrideOpenCodeToolDefinition(definition, (definition) => {
                    if (replaceBuiltInGlob) {
                        definition.name = BUILTIN_TOOL_NAME_GLOB;
                    }
                    return definition;
                }));
            }
            editor.add(createEffectiveValueTool(ctx));
        });
        return async () => {
            await tool.dispose();
            await evaluate.dispose();
        };
    }
});
//# sourceMappingURL=index.js.map