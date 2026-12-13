
禁止主動確認依賴是否存在，如果需要使用依賴，請直接使用，如果依賴不存在，請報告

## `typeOpenCodeToolDefinition` 系列對應關係 / Output Mapping

- `definition.output` 對應的是 `execute()` 回傳的 `ToolResult` 的 `content` 或 `output`。
- `definition.options.codemode.output` 對應的是 `execute()` 回傳的 `ToolResult` 的 `output`。
- `definition.execute()` 的結果必須繼承 `IOpenCodeToolResult`。

