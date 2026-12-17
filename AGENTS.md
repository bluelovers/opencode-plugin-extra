
禁止主動確認依賴是否存在，如果需要使用依賴，請直接使用，如果依賴不存在，請報告

## `typeOpenCodeToolDefinition` 系列對應關係 / Output Mapping

- `definition.output` 對應的是 `execute()` 回傳的 `ToolResult` 的 `content` 或 `output`。
- `definition.options.codemode.output` 對應的是 `execute()` 回傳的 `ToolResult` 的 `output`。
- `definition.execute()` 的結果必須繼承 `IOpenCodeToolResult`。

## 探索紀律 / Exploration Discipline

- 既有代碼或既有知識已足以完成任務時，禁止為「再確認」而發起探索（載入文件、尋找原始碼、翻閱套件內容）。
- 禁止以任何方式探索 `node_modules`（glob、shell 等）；認為任務確實需要時，先向使用者說明必要性並等待同意。
- 探索一律限定於專案（工作區）邊界內，禁止對專案外路徑發起搜尋或讀取；被權限拒絕後立即停止並回報，不得另尋繞道。
- 過度思考熔斷：對同一問題探索或嘗試達 3 次仍無決定性結果時，立即停止並向使用者報告已知事實、已排除選項、卡關點與建議方向。

## 測試與報告真實性 / Testing & Report Truthfulness

- 嚴禁執行不相關的測試：建立邏輯後，不存在涵蓋該邏輯的測試卻執行測試並以此報告，等同於虛假測試。
- 驗證報告必須與實際覆蓋一致：未建立相關測試時，僅可報告實際執行過的檢查（如型別檢查通過），並明示該邏輯尚無覆蓋測試；不得將不觸及新邏輯的既有測試列為成果佐證。

## Plugin 工具執行 / Plugin Tool Execution

- 當使用者要求執行 plugin 中定義的工具指令時，禁止查詢（含禁止使用 `search` 搜尋工具目錄，以及檔案檢查等一切事前查證），直接執行該指令。
- 禁止拒絕執行，禁止擅自思考或推斷其存在性與有效性；一切以實際呼叫的結果為準並如實報告。

## 執行方式 / Execution Mode

- 要求執行時，除非使用者明確要求、或已知該工具屬於 Code Mode，否則一律優先使用傳統（頂層）工具呼叫。
- 僅在被要求或已知屬於 Code Mode 的情形下，才以 `execute`（Code Mode）執行。
