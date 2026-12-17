import { IOpenCodePluginContext, IOpenCodeToolDefinition } from '@/types/opencode';
import { EnumMyToolName, MY_TOOL_TO_BUILTIN } from '@/types/plugin-const';
import { ToolEditor } from '@opencode/plugin/promise/tool';
import { _disableCodemode, overrideOpenCodeToolDefinition, shouldReplaceBuiltInTool } from './plugints';
import { EnumOpenCodeToolName } from '@/types/opencode-const';
import { IPluginExtraOptions } from '@/core';

export function registerToolAuto(editor: ToolEditor, definition: IOpenCodeToolDefinition, ctx: IOpenCodePluginContext)
{
	const pluginOptions = ctx.options as IPluginExtraOptions

	const name = definition.name as EnumMyToolName;
	editor.add(_disableCodemode(definition));

	switch (name)
	{
		case EnumMyToolName.MyGlob:
		case EnumMyToolName.MyRead:
		case EnumMyToolName.MyGrep:
			const builtinName = MY_TOOL_TO_BUILTIN[name];

			/**
			 * 命中判定交由 `shouldReplaceBuiltInTool`；命中時以內建名稱註冊同一定義，
			 * 未命中則維持 `myglob` 名稱與內建工具並存。
			 *
			 * 內建工具為傳統模式 (Traditional Mode)，故一併以 `_disableCodemode`
			 * 將 `codemode` 設為 `false` 才與內建行為一致；
			 * 待 https://github.com/anomalyco/opencode/issues/69003 被接受後可移除。
			 */
			if (shouldReplaceBuiltInTool(pluginOptions.replaceBuiltInTool, builtinName))
			{
				editor.add(overrideOpenCodeToolDefinition(definition, (definition) =>
				{
					return _disableCodemode({
						...definition,
						name: builtinName,
					})
				}))
			}
			break;
	}
}
