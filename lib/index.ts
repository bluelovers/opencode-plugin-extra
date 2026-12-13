/**
 * `myglob`：與內建 `glob` 同構的路徑搜尋工具 (Path Search Tool)。
 *
 * 權限 (Permission) 一律以內建 `glob` 的 action 參與同一套 session 規則，
 * 因此 deny / ask 的命中判定與內建工具共用；拒絕發生時，
 * 錯誤訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)。
 */
import { Plugin } from '@opencode/plugin'
import { createMyGlobTool } from './tool/myglob.js'
import { createMyReadTool } from './tool/myread.js'
import { OPENCODE_EXTERNAL_DIRECTORY_ACTION, OPENCODE_GLOB_ACTION, OPENCODE_READ_ACTION } from './types/opencode-const.js'
import { PLUGIN_ID, PLUGIN_NAMESPACE } from './types/plugin-const.js'
import { createEffectiveValueTool } from './tool/effective-value.js'
import { overrideOpenCodeToolDefinition } from './opencode/plugints.js'

/** 內建工具名稱 (Built-in Tool Name)：`replace` 命中時以此名稱註冊，覆蓋同名內建工具 */
const BUILTIN_TOOL_NAME_GLOB = 'glob' as const;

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
	replaceBuiltInTool?: boolean | { [toolName in typeof BUILTIN_TOOL_NAME_GLOB]?: boolean }
}

export default Plugin.define({
	id: PLUGIN_ID,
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

		/** 觀察某次呼叫的權限評估效果，用來指出 ask 是由哪次評估觸發 */
		const evaluate = await ctx.permission.hook('evaluate', (event) =>
		{
			if (!event.source || event.source.type !== 'tool') return
			const callID = String(event.source.id)
			if (event.action === OPENCODE_GLOB_ACTION || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION)
			{
				observations.set(callID, { effect: event.effect })
			}
			if (event.action === OPENCODE_READ_ACTION || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION)
			{
				readObservations.set(callID, { effect: event.effect })
			}
		})

		const replaceOption = pluginOptions.replaceBuiltInTool

		/**
		 * 內建 `glob` 的取代判定：`replace` 為全域 `true`，或逐項設定中 `glob` 為 `true` 時生效。
		 * 命中時以內建名稱註冊同一定義，未命中則維持 `myglob` 名稱與內建工具並存。
		 */
		const replaceBuiltInGlob = replaceOption === true
			|| (typeof replaceOption === 'object' && replaceOption[BUILTIN_TOOL_NAME_GLOB] === true)

		const tool = await ctx.tool.transform((editor) =>
		{
			editor.namespace({
				name: PLUGIN_NAMESPACE,
				description: 'Arise namespace',
			})

			editor.add(definition)
			editor.add(readDefinition)

			if (replaceBuiltInGlob)
			{
				editor.add(overrideOpenCodeToolDefinition(definition, (definition) =>
				{
					if (replaceBuiltInGlob)
					{
						definition.name = BUILTIN_TOOL_NAME_GLOB
					}
					return definition
				}))
			}

			editor.add(createEffectiveValueTool(ctx))
		})

		return async () =>
		{
			await tool.dispose()
			await evaluate.dispose()
		}
	},
})
