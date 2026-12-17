# exclude 樣式實測 (Exclude Pattern Behavior)

本文件記錄 `myglob` 與 `mygrep` 的 `exclude` 參數在實際執行下的行為差異、工具間比較與注意事項。
所有結論皆來自實證測試（`test/exclude-pattern.test.ts`），非推測；修正描述文案或行為時須以該測試為準。

## 測試方式 (Test Setup)

- 固定樣本 (Fixture)：`test/fixtures/exclude/`，刻意布置五種路徑：

  ```
  test/fixtures/exclude/
  ├── dist/bundle.js           ← 頂層 dist
  ├── dist/nested/deep.js      ← 頂層 dist 的巢狀內容
  ├── src/app.ts               ← 一般原始檔
  ├── src/types.d.ts           ← 巢狀宣告檔
  └── vendor/dist/style.css    ← 非頂層的同名 dist
  ```

- 測試以表驅動 (Table-driven) 對每種 `exclude` 樣式斷言確切結果，並以 `t.assert.snapshot` 鎖定快照；
  另以專案目錄的 `test/**/*.ts` 做三態對照（不排除 / `*.d.ts` / `**/*.d.ts`）。

## 實測結果 (Empirical Results)

| `exclude` 樣式 | `myglob` | `mygrep` |
| --- | --- | --- |
| `dist` | 排除頂層 `dist/` 及其全部內容（含 `dist/nested/`）；**不排除** `vendor/dist/` | 同左 |
| `dist/**` | 與 `dist` 完全相同（實測無差異） | 同左 |
| `**/dist/**` | 任意層級名為 `dist` 的目錄全排除 | 同左 |
| `*.d.ts` | **無法**排除巢狀的 `src/types.d.ts`（僅匹配根層） | ✓ 任意層級皆排除 |
| `**/*.d.ts` | ✓ 任意層級與根層皆排除 | ✓ |

## 工具間差異 (Cross-tool Differences)

差異根源在比對層 (Matching Layer)：

- **`myglob`**：`exclude` 直接交給 `fast-glob` 的 `ignore` 清單，
  樣式以 root 相對路徑比對——`*` **不跨目錄層**，故 `*.d.ts` 只命中根層，巢狀宣告檔需 `**/*.d.ts`。
- **`mygrep`**：除檔案發現的 `ignore` 外，另有 `createGlobMatcher` 比對層，
  以「root 相對路徑**或檔名** (basename) 任一命中」判定（與 ripgrep 的 `--glob` 語意向齊），
  故 `*.d.ts` 透過 basename 即可命中任意層級。

## 注意事項 (Caveats)

1. **宣告檔排除樣式不可跨工具共用**：`myglob` 必須寫 `**/*.d.ts`，`mygrep` 寫 `*.d.ts` 即可；
   兩者寫 `**/*.d.ts` 均正確，需要統一時以 `**/*.d.ts` 為安全預設。
2. **`dist` 與 `dist/**` 無差異**：皆只排除頂層，欲排除任意層級的 `dist` 一律用 `**/dist/**`。
3. **同名目錄不等於同一目錄**：`dist` 不會排除 `vendor/dist`——樣式錨定的是路徑位置而非目錄名。
4. **描述文案與實證綁定**：schema 欄位描述（`lib/tool/myglob/schema.ts`、`lib/tool/mygrep/schema.ts`）
   與工具層描述中的範例皆依本實證撰寫；若 exclude 行為變更，須同步更新描述與 `test/exclude-pattern.test.ts`，
   避免描述寫出可被測試推翻的假話。
