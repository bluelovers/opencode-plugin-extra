# 建立工具 (Tool Creation)

本文件說明在本插件建立「my 系列工具」（與 OpenCode 內建工具同構的插件工具）的基本流程與關鍵知識。
既有實作為 `myglob`、`myread`、`mygrep`，新增工具時一律以其為參考範本 (Reference Implementation)。

## 檔案結構

每個工具由三個檔案組成，職責分層：

| 檔案 | 職責 |
| --- | --- |
| `lib/tool/my<name>.ts` | 工具外殼 (Tool Shell)：權限閘門 (Permission Gate) 與 `execute` 入口 |
| `lib/tool/my<name>/schema.ts` | 輸入／輸出結構 (Input / Output Schema) 與對應型別 |
| `lib/tool/my<name>/search.ts` | 核心邏輯 (Search Core)：正規化、搜尋、結果組裝；不依賴權限系統的純邏輯，契約可獨立驗證 |

## 建立流程

### 1. 註冊型別與常數

- `lib/types/opencode-const.ts`：於 `EnumOpenCodeToolName` 加入對應的內建工具名（如 `Grep = "grep"`），
  此值同時作為權限評估的 action。
- `lib/types/plugin-const.ts`：於 `EnumMyToolName` 加入 `My<Name> = "my<name>"`，
  並於 `MY_TOOL_TO_BUILTIN` 補上對應關係——該表以 `satisfies Record<EnumMyToolName, EnumOpenCodeToolName>` 約束，
  漏填會直接編譯失敗。

### 2. 建立 schema

- 以 effect 的 `Schema.Struct` 定義輸入；未包進 `Schema.optional` 的欄位即為必填。
- 欄位描述以 `annotate({ description })` 掛在欄位自身的 schema 上，供工具層轉為欄位說明；
  描述文案應與內建工具同參數對齊，新增或刻意不同的參數（如 `mygrep` 的 `path` 陣列與 `exclude`）須如實註明。
- 輸出 schema 描述結構化 `output` 的形狀。
- 型別派生：
  - `ISchemaToType<typeof XxxInputSchema>` → 工具輸入介面 `IXxxInput`；
  - `ITSRefineOverrideTypeWithSameKeyOnly<IXxxInput, { ... }>` → 正規化選項型別
    （把 `string | string[]` 這類可選形狀收斂為必填的 `readonly string[]`）；
  - 另定義權限中繼資料 (Permission Metadata) 型別，提供規則判定與拒絕說明所需的搜尋上下文。

### 3. 建立核心邏輯

- `normalizeXxxOptions(input)`：把工具輸入收斂為已解析的選項——
  字面 `"undefined"` / `"null"` 與內建工具同樣視為未指定；字串或陣列（含 JSON 字串序列化的陣列）
  一律經共用的 `normalizeStringList` 還原；預設值經 `resolveLimit` 等共用 resolver 取得。
- 搜尋與比對：檔案發現交由既有依賴（如 `fast-glob` 的 `globStream` 串流）、比對交由執行期引擎；
  收斂時於上限 (Limit) 處停止並標記截斷 (Truncated)，使串流不必展開整個目錄樹。
- `buildXxxResult(location, collection, ignored)`：組裝回傳值——
  結構化路徑以 `toPosixRelative` 轉為 Location 相對 POSIX 形式；內容 (Content) 文案
  一律引用 `lib/output-format.ts` 的 `MESSAGE_TEXT`，不得就地散落字串常數。
- 共用邏輯（正規化、比對器 `createGlobMatcher、路徑轉換、文案）一律復用共用模組，**禁止複製**（SSoT）。

### 4. 建立工具外殼

`createMy<Name>Tool(ctx)` 回傳掛載物 `{ definition, observations }`，讓工具定義與權限觀察共用狀態：

```ts
export const createMy<Name>Tool = (ctx: IOpenCodePluginContext): IMyToolDefinition =>
{
	const observations = new Map<string, IPermissionObservation>()
	const authorize = createPermissionAuthorizer(ctx, observations)

	const definition = typeOpenCodeToolDefinitionWithCodemode({
		name: EnumMyToolName.My<Name>,
		description: '...',
		options: {
			permission: EnumOpenCodeToolName.<Name>,
			codemode: { output: XxxOutputSchema },
		},
		input: XxxInputSchema,
		output: XxxOutputSchema,
		execute: async (raw, context) =>
		{
			const options = normalizeXxxOptions(raw as IXxxInput)
			// 閘門與搜尋，見下方「權限模型」
		},
	})

	return { definition, observations }
}
```

`execute` 內的閘門順序固定：

1. 路徑解析與存在性檢查（不存在、型態不符各自拋出獨立訊息）；
2. 忽略判定 (Ignore Verdict)：被忽略目標不參與搜尋——部分有效則繼續並保留回報，
   全部無效才拋錯（回傳 0 筆無法區分「無結果」與「目標被忽略」）；
3. 外部目錄授權：`isOutsideLocation` 命中時以 `OPENCODE_EXTERNAL_DIRECTORY_ACTION` 授權；
4. 工具 action 授權：以 `EnumOpenCodeToolName.<Name>` 評估搜尋目標；
5. 執行搜尋並回傳結果。

### 5. 於 `lib/index.ts` 註冊

1. 呼叫 `createMy<Name>Tool(ctx)` 取得 `{ definition, observations }`；
2. 於 `permission.hook('evaluate')` 鉤子中，當 `event.action` 為該工具的 action 或
   `OPENCODE_EXTERNAL_DIRECTORY_ACTION` 時，把 `event.effect` 寫入 `observations`；
3. 於 `ctx.tool.transform` 內以 `registerToolAuto(editor, definition, ctx)` 註冊。

### 6. 驗證

- 先為新工具建立**相關測試**，再於工作收尾一次性執行型別檢查與測試（`pnpm run test`）；
  **嚴禁執行與本次變更無關的測試**。

## 關鍵知識

### 權限模型 (Permission)

- 權限一律以**內建工具的 action** 參與同一套 session 規則，因此 deny / ask 的命中判定與內建工具共用，
  使用者既有規則對 my 系列工具自動生效。
- 兩道閘門與內建工具同序：先處理外部目錄（Location 之外），再評估工具 action。
- `observations` 由外層 `evaluate` 鉤子寫入，工具定義的拒絕說明讀取同一份記錄——
  掛載物 `{ definition, observations }` 即為兩者共用狀態的機制，不必跨模組宣告可變全域；
  拒絕訊息會指出觸發的規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬的層 (Layer)，
  讓模型能據此修正輸入而不是盲目重試。

### 輸出契約 (Tool Result Contract)

- `definition.execute()` 的回傳必須繼承 `IOpenCodeToolResult`（`{ output, content, metadata }`）。
- `definition.output` 對應回傳的 `content` 或 `output`。
- `definition.options.codemode.output` 對應回傳的 `output`（結構化輸出的 schema）。

### 錯誤訊息設計

- 區分「路徑狀態」（不存在／非目錄／被忽略）與「無結果」，各自獨立訊息，
  避免把參數錯誤轉換成「目標不存在」的錯誤事實。
- 零結果與截斷 (Truncated) 皆須明確呈現，使呼叫端能分辨「確實沒有」與「結果不完整」。

### 單一事實來源 (SSoT)

共用邏輯集中於單一模組，新工具一律引用、禁止複製：

| 共用模組 | 內容 |
| --- | --- |
| `lib/util/options.ts` | 整數／上限解析、字串清單正規化（含 JSON 還原） |
| `lib/util/matcher.ts` | glob 比對器 `createGlobMatcher`（`dot` + `nonegate` 語意） |
| `lib/output-format.ts` | 搜尋文案 `MESSAGE_TEXT`、路徑轉換 `toPosixRelative`、拒絕訊息組裝 |
| `lib/tool/myglob/search.ts` | 忽略判定 `ignoreReasonOf`、忽略原因文案、忽略樣式常數 |
