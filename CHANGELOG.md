# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.0.3](https://github.com/bluelovers/opencode-plugin-extra/compare/opc-arise@1.0.2...opc-arise@1.0.3) (2026-12-12)



### 🛠　Build System

* **deps:** 將 @opencode/schema 與 effect 從開發依賴移至正式依賴 ([90844bf](https://github.com/bluelovers/opencode-plugin-extra/commit/90844bf1164e29c61245e55dbfda59f200147c82))



## [1.0.2](https://github.com/bluelovers/opencode-plugin-extra/compare/opc-arise@1.0.1...opc-arise@1.0.2) (2026-12-12)

**Note:** Version bump only for package opc-arise





## 1.0.1 (2026-12-12)



### 🐛　Bug Fixes

* **core:** 細分搜尋路徑錯誤訊息並修正截斷顯示數量 ([2c415e1](https://github.com/bluelovers/opencode-plugin-extra/commit/2c415e17182b7b4c3c81431c8b891d363f1f8ba9))
* **core:** 擴充搜尋功能以支援符號連結追蹤與隱藏檔過濾優化 ([b9505a4](https://github.com/bluelovers/opencode-plugin-extra/commit/b9505a42ca6e79d187e9c25adc7267bf840b4884))
* **effective-value:** 優化頂層鍵值搜尋效能並修正環境變數讀取方式 ([ae71e8d](https://github.com/bluelovers/opencode-plugin-extra/commit/ae71e8d21e4bf9fe5e5fd838a3d303d57e2f01ac))
* **plugins:** 啟用 myglob 與 effective-value 的 codemode 模式 ([3b3414a](https://github.com/bluelovers/opencode-plugin-extra/commit/3b3414aa7698d28adc281e01923be73d80415d70))


### ✨　Features

* **api:** 新增搜尋深度 (deep) 參數支援與絕對路徑驗證 ([30764cd](https://github.com/bluelovers/opencode-plugin-extra/commit/30764cdf9f97f9f601c79b6b5c8c509c0258b9ee))
* **api:** 擴充搜尋參數支援排除樣式與多重模式及輸出格式選擇 ([cc418ac](https://github.com/bluelovers/opencode-plugin-extra/commit/cc418ac6c3600dfd6fdcadbee5427709992fac4a))
* **plugin:** 新增插件設定介面並支援取代內建工具 ([5974325](https://github.com/bluelovers/opencode-plugin-extra/commit/5974325bd359a00f11fb7e39b706eb25c14b3dcd))
* **plugin:** 新增 effective-value 工具插件以計算設定生效值 ([a7f8692](https://github.com/bluelovers/opencode-plugin-extra/commit/a7f8692af0e8390ac611c06bef70f77a8875aec7))
* **plugin:** 新增 myglob 路徑搜尋工具插件 ([59db352](https://github.com/bluelovers/opencode-plugin-extra/commit/59db35224a995a3161cd30ae5a1aa16cfc0cd2ff))
* **ui:** 優化 myglob 插件輸出格式並新增類型定義 ([aa896f5](https://github.com/bluelovers/opencode-plugin-extra/commit/aa896f56e271faa49eeb80038e1248c16ed84b51))


### 📦　Code Refactoring

* **api:** 重構搜尋函數參數為物件結構 ([deb6336](https://github.com/bluelovers/opencode-plugin-extra/commit/deb6336e53c04b335e4ef45db3a78d509a1da16b))
* **core:** 提取常數定義至獨立類型模組 ([b4c4a29](https://github.com/bluelovers/opencode-plugin-extra/commit/b4c4a29267c080223aeee737625d968f09c46cfe))
* **core:** 精簡權限拒絕訊息的輸出結構 ([389524d](https://github.com/bluelovers/opencode-plugin-extra/commit/389524d96beff777ad3329445559b8c75fde5931))
* **core:** 實作目錄忽略機制與搜尋路徑合法性檢查 ([e1b7269](https://github.com/bluelovers/opencode-plugin-extra/commit/e1b7269c3e5ce4c676f07bb8e7356056e90e94a5))
* **core:** 使用 picomatch 取代自定義正規表示式進行路徑比對 ([4563ede](https://github.com/bluelovers/opencode-plugin-extra/commit/4563ede70a67dd741e8743db4b46129e804796c0))
* **core:** 使用 fast-glob 優化路徑搜尋邏輯 ([af8cdca](https://github.com/bluelovers/opencode-plugin-extra/commit/af8cdca021b788349032814cbed04b82416d8125))
* **effective-value:** 封裝權限層讀取邏輯並優化路徑處理 ([f0930f7](https://github.com/bluelovers/opencode-plugin-extra/commit/f0930f75889ba4669cdf1860007f14bcfbca7033))
* **effective-value:** 統一介面命名規範並移除冗餘解析邏輯 ([cc762bd](https://github.com/bluelovers/opencode-plugin-extra/commit/cc762bd37ee96274dea5db72e6ce1fd8fd84e9d4))
* **lib:** 重構工具模組結構並遷移至 lib 目錄 ([e162024](https://github.com/bluelovers/opencode-plugin-extra/commit/e162024f69e034638ddea3096f3ae064bfe21b2b))
* **lib:** 強化防禦性型別轉換機制並定義結構化欄位介面 ([a3006bf](https://github.com/bluelovers/opencode-plugin-extra/commit/a3006bf3f39840cf457fe90b52681cc2692cb8b3))
* **lib:** 強化類型安全性與泛型支援 ([b0c6dce](https://github.com/bluelovers/opencode-plugin-extra/commit/b0c6dcebc7eade042cd32e233d050bfc923bedd2))
* **lib:** 抽離輸出格式化邏輯至獨立模組 ([2e8bdbd](https://github.com/bluelovers/opencode-plugin-extra/commit/2e8bdbd6431ce77fbc70dddac1bf126e5c599e20))
* **plugin:** 優化 myglob 類型定義與介面結構 ([a52a42a](https://github.com/bluelovers/opencode-plugin-extra/commit/a52a42ab74f705d8283f40fe30a973bb7d51e919))
* **plugins:** 優化插件匯出方式為直接轉發 ([a54a049](https://github.com/bluelovers/opencode-plugin-extra/commit/a54a04962e467f65e0967a144a390611395aecb3))
* **tool:** 使用 Schema 定義工具輸入結構以取代原始 JSON Schema ([d3609c1](https://github.com/bluelovers/opencode-plugin-extra/commit/d3609c112d2077deb03a5c16d7df86aeadc6d027))
* **types:** 引入 typeOpenCodeToolDefinition 以強化工具定義的型別安全性 ([ee621fa](https://github.com/bluelovers/opencode-plugin-extra/commit/ee621fa68800c0ad66393496ac8736d9f1dfc150))
* **types:** 優化拒絕訊息型別定義並簡化錯誤處理邏輯 ([99cfc3f](https://github.com/bluelovers/opencode-plugin-extra/commit/99cfc3fca05617cc2a2b36092ec5258eae5b5347))
* **types:** 定義工具錯誤介面並優化輸出格式化邏輯 ([58e8ebb](https://github.com/bluelovers/opencode-plugin-extra/commit/58e8ebb09d6823fc4374cd7b1dfaeb1a5230ed97))
* **ui:** 優化搜尋結果輸出格式與總數顯示邏輯 ([bace767](https://github.com/bluelovers/opencode-plugin-extra/commit/bace7674b183584dd4be91e36ec4861c5bfe7e9a))


### 📚　Documentation

* **ui:** 更新搜尋結果輸出格式說明 ([60625d0](https://github.com/bluelovers/opencode-plugin-extra/commit/60625d06c5778cc39315ce9459a9d6dcc2fbbd56))


### 💎　Styles

* **core:** 優化權限拒絕訊息的文字描述 ([799527a](https://github.com/bluelovers/opencode-plugin-extra/commit/799527a68b763ce3b0fd0a2e5b5696980f644afa))


### 🛠　Build System

* 更新依賴版本並初始化 pnpm workspace ([8158eed](https://github.com/bluelovers/opencode-plugin-extra/commit/8158eedd759323208d92d7deb9f2418781ff162c))


### 🔖　Miscellaneous

* . ([3edf91b](https://github.com/bluelovers/opencode-plugin-extra/commit/3edf91bfc12b0308c92274311a803177babea157))
* init ([be574a0](https://github.com/bluelovers/opencode-plugin-extra/commit/be574a02f38b8ce1fd6fafc82246917614972b6d))
