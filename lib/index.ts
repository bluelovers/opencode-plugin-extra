/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { Plugin } from '@opencode/plugin'
import { createMyGlobTool } from './tool/myglob.js'
import { createMyGrepTool } from './tool/mygrep.js'
import { createMyReadTool } from './tool/myread.js'
import { OPENCODE_EXTERNAL_DIRECTORY_ACTION, EnumOpenCodeToolName } from './types/opencode-const.js'
import { PLUGIN_ID, PLUGIN_NAMESPACE, EnumMyToolName, MY_TOOL_TO_BUILTIN } from './types/plugin-const.js'
import { createEffectiveValueTool } from './tool/effective-value.js'
import { overrideOpenCodeToolDefinition, shouldReplaceBuiltInTool, IReplaceBuiltInToolOption, _disableCodemode } from './opencode/plugints.js'
import { registerToolAuto } from './opencode/tool.js'

/**
 * 插件設定 (Plugin Options)：`ctx.options` 內建為寬鬆的 Record，
 * 以本介面收斂設定鍵的型別，供插件內部安全讀取。
 */
export interface IPluginExtraOptions
{
	disable?: boolean;
	/**
	 * 是否取代內建工具 (Built-in Tool)：
	 * `true` 全部取代，或以工具名稱逐項指定（如 `{ glob: true }`）；未設定時維持內建工具。
	 */
	replaceBuiltInTool?: IReplaceBuiltInToolOption;
}

export { PLUGIN_ID }

export function registerPlugin(pluginID?: typeof PLUGIN_ID | (string & {}))
{
	return Plugin.define({
		id: pluginID ?? PLUGIN_ID,
		async setup(ctx)
		{
			/** 插件設定 (Plugin Options)：`ctx.options` 為寬鬆 Record，轉型為已收斂的設定型別後讀取 */
			const pluginOptions = (ctx.options ?? {}) as IPluginExtraOptions

			if (pluginOptions.disable)
			{
				return async () => void 0;
			}

			/** 工具定義與其權限評估觀察 (Permission Observation) 同批建立，兩者共用同一份記錄 */
			const { definition, observations } = createMyGlobTool(ctx)
			const { definition: readDefinition, observations: readObservations } = createMyReadTool(ctx)
			const { definition: grepDefinition, observations: grepObservations } = createMyGrepTool(ctx)

			/** 觀察某次呼叫的權限評估效果，用來指出 ask 是由哪次評估觸發 */
			const evaluate = await ctx.permission.hook('evaluate', (event) =>
			{
				if (!event.source || event.source.type !== 'tool') return
				const callID = String(event.source.id)
				if (event.action === EnumOpenCodeToolName.Glob || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION)
				{
					observations.set(callID, { effect: event.effect })
				}
				if (event.action === EnumOpenCodeToolName.Read || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION)
				{
					readObservations.set(callID, { effect: event.effect })
				}
				if (event.action === EnumOpenCodeToolName.Grep || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION)
				{
					grepObservations.set(callID, { effect: event.effect })
				}
			})

			const tool = await ctx.tool.transform((editor) =>
			{
				editor.namespace({
					name: PLUGIN_NAMESPACE,
					description: 'Arise namespace',
				})

				registerToolAuto(editor, definition, ctx);
				registerToolAuto(editor, readDefinition, ctx);
				registerToolAuto(editor, grepDefinition, ctx);

				editor.add(createEffectiveValueTool(ctx))
			})

			return async () =>
			{
				await tool.dispose()
				await evaluate.dispose()
			}
		},
	})
}

export default registerPlugin()
