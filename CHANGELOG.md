# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [1.0.6](https://github.com/bluelovers/opencode-plugin-extra/compare/opc-arise@1.0.5...opc-arise@1.0.6) (2026-12-18)



### 📚　Documentation

* **myglob:** 更新工具描述以說明支援陣列模式 ([db25d84](https://github.com/bluelovers/opencode-plugin-extra/commit/db25d84ee7fa064811c065db9ef18080a95f5685))


### 🛠　Build System

* update build ([1600df3](https://github.com/bluelovers/opencode-plugin-extra/commit/1600df38c28b6f6f70d11b980e405a52cc66393d))


### 🔖　Miscellaneous

* . ([56b144e](https://github.com/bluelovers/opencode-plugin-extra/commit/56b144e05bd714169e66ff2165558d456723156a))



## [1.0.5](https://github.com/bluelovers/opencode-plugin-extra/compare/opc-arise@1.0.4...opc-arise@1.0.5) (2026-12-17)



### 🚀　Performance Improvements

* **mygrep:** 優化搜尋效能與匹配邏輯 ([a1dba7a](https://github.com/bluelovers/opencode-plugin-extra/commit/a1dba7a5d4474733b589c18674465212855a07c0))


### 📚　Documentation

* **docs:** 新增排除模式行為說明文件 ([c700b24](https://github.com/bluelovers/opencode-plugin-extra/commit/c700b24ac5793cfb679939440bf031aa15a32d1e))


### 🚨　Tests

* **tool:** 優化 myglob 與 mygrep 的排除模式功能並新增測試 ([584f021](https://github.com/bluelovers/opencode-plugin-extra/commit/584f021b622e5683b275bdaaa3cce6d189602b96))


### 🛠　Build System

* **deps:** 更新 @opencode/schema 版本至 ^2.6.2 ([20622c9](https://github.com/bluelovers/opencode-plugin-extra/commit/20622c9f80c84ac2982934ae5af59e61342c57a9))


### 🔖　Miscellaneous

* . ([e498ea7](https://github.com/bluelovers/opencode-plugin-extra/commit/e498ea7f0f2c7ead1d793b65f441005064c99893))



## [1.0.4](https://github.com/bluelovers/opencode-plugin-extra/compare/opc-arise@1.0.3...opc-arise@1.0.4) (2026-12-17)


### BREAKING CHANGES

* **tool:** 強化樣式清單解析邏輯以支援 JSON 字串格式



### 🐛　Bug Fixes

* **opencode:** 在註冊 Arise 命名空間工具時強制禁用 codemode ([dc0d1b9](https://github.com/bluelovers/opencode-plugin-extra/commit/dc0d1b95c5b21b15b06ec88b4d2d168cedb83e96))
* **opencode:** 確保替換內建工具時禁用 codemode 以維持行為一致 ([eab35b6](https://github.com/bluelovers/opencode-plugin-extra/commit/eab35b61d27d654b3ebe978310e84b1e215c459f)), closes [#69003](https://github.com/bluelovers/opencode-plugin-extra/issues/69003)
* **tool:** 為 effective-value 工具結果增加型別約束 ([30d842b](https://github.com/bluelovers/opencode-plugin-extra/commit/30d842b23661017e64f2d94a2f5515dbb4696497))
* **tool:** 強化樣式清單解析邏輯以支援 JSON 字串格式 ([e8b5bb7](https://github.com/bluelovers/opencode-plugin-extra/commit/e8b5bb77d8834c9c98025e9b2325054fd287561c))


### ✨　Features

* **api:** 建立套件進入點並優化匯出結構 ([53cb5dc](https://github.com/bluelovers/opencode-plugin-extra/commit/53cb5dc0166a4b17c8c900c2f6df23247c2267b5))
* **myglob:** 實作樣式忽略判定機制並優化搜尋流程 ([1abd95c](https://github.com/bluelovers/opencode-plugin-extra/commit/1abd95cfff5f0e83137c13a817fed6a0421c2775))
* **myread:** 抽離分頁邏輯至獨立模組並新增單元測試 ([425e233](https://github.com/bluelovers/opencode-plugin-extra/commit/425e23318be26e33fe6bb881d3b9ad7d76bead5a))
* **myread:** 強化檔案讀取功能並對齊內建 read 規格 ([732c803](https://github.com/bluelovers/opencode-plugin-extra/commit/732c803dace328a8b67987d68dcc7c38e471a4b5))
* **plugin:** 引入插件命名空間並支援工具定義覆蓋 ([54d984e](https://github.com/bluelovers/opencode-plugin-extra/commit/54d984e8285c852c9a714abf7078a0006b9e7c8a))
* **tool:** 新增 mygrep 工具並重構插件註冊機制 ([f2cb3c8](https://github.com/bluelovers/opencode-plugin-extra/commit/f2cb3c81a3b79e97bfa4d5f2dafe7fd3c4a14215))
* **tool:** 新增 myread 工具並重構權限驗證邏輯 ([078968e](https://github.com/bluelovers/opencode-plugin-extra/commit/078968e1799fdf84d7443b2a92b8cbece6df8316))
* **tool:** 擴充 myglob 工具功能並強化類型安全性 ([85770c6](https://github.com/bluelovers/opencode-plugin-extra/commit/85770c635f61e6232c8c45f1fc3c231c1be24dff))
* **types:** 新增 OpenCode 工具結果介面並強化工具定義型別 ([54b7c7c](https://github.com/bluelovers/opencode-plugin-extra/commit/54b7c7cee3c4ba45fe7f353645fa60380adda5a6))
* **types:** 優化工具定義的型別推導與註解說明 ([dd3e9ac](https://github.com/bluelovers/opencode-plugin-extra/commit/dd3e9ace497bc8d68f374341cd1fcdc027337e53))


### 📦　Code Refactoring

* **config:** 使用列舉 (Enum) 管理工具名稱與內建工具對應關係 ([e038f5e](https://github.com/bluelovers/opencode-plugin-extra/commit/e038f5eb0087e720afa1d60887f72018ef6fbf93))
* **core:** 重構插件進入點並整合工具註冊邏輯 ([5d79fec](https://github.com/bluelovers/opencode-plugin-extra/commit/5d79fec8ac75ae89960ca6a9d53351e0717a29d7))
* **core:** 優化內建工具替換邏輯的執行流程 ([3fa67f2](https://github.com/bluelovers/opencode-plugin-extra/commit/3fa67f221b8f9b789298321ce34fec2b408bee12))
* **core:** 重構權限驗證邏輯並統一工具定義介面 ([c9f7a37](https://github.com/bluelovers/opencode-plugin-extra/commit/c9f7a3790c091a857bfcc4fa7f2b622c4f789458))
* **core:** 模組化權限類型定義與優化 myglob 輸入結構 ([3dd7974](https://github.com/bluelovers/opencode-plugin-extra/commit/3dd7974fcd01639ffff773d8aeb3080cb6a6c7b2))
* **myglob:** 改進路徑解析邏輯並統一使用 upath2 ([efe6858](https://github.com/bluelovers/opencode-plugin-extra/commit/efe68589a4eb8f4f8aa1e49de8dbe2a50f25d8bf))
* **myglob:** 抽離搜尋核心邏輯至獨立模組並新增單元測試 ([58a467e](https://github.com/bluelovers/opencode-plugin-extra/commit/58a467ee1a73d00bc40e3c2b48aa6fe812bf753a))
* **myglob:** 重構專案結構並優化插件實作 ([649f20c](https://github.com/bluelovers/opencode-plugin-extra/commit/649f20c58ba50ea1942c64447d9a673938cb425f))
* **mygrep:** 優化 fast-glob 匯入方式 ([4661e3c](https://github.com/bluelovers/opencode-plugin-extra/commit/4661e3cfb4abfca27ae7a96035400cffc2168e51))
* **myread:** 簡化 INormalizeReadOptions 型別定義 ([0320946](https://github.com/bluelovers/opencode-plugin-extra/commit/03209461a163fcb201a9a6c2f68c1f54e751cb26))
* **opencode:** 修正工具註冊邏輯與路徑引用 ([6871f11](https://github.com/bluelovers/opencode-plugin-extra/commit/6871f11f8fb1fcc80f77d11765bf9bd9291bcf17))
* **opencode:** 封裝工具自動註冊邏輯 ([fd0e08b](https://github.com/bluelovers/opencode-plugin-extra/commit/fd0e08b56430cf1d80142492dcd5230cb1015997))
* **opencode:** 強化工具定義的型別約束與 codemode 結構化支援 ([24fad77](https://github.com/bluelovers/opencode-plugin-extra/commit/24fad778b3831087783898ebb7f94ea65890c306))
* **schema:** 優化 Schema 型別轉換邏輯與輸入約束 ([2a4d4b8](https://github.com/bluelovers/opencode-plugin-extra/commit/2a4d4b8c2394b8fcf1d8540acc8f8c05e87f185e))
* **tool:** 優化 myglob schema 定義並移除冗餘介面 ([88c1641](https://github.com/bluelovers/opencode-plugin-extra/commit/88c1641d9331cb5e9d7be6c010d15bade268b1cb))
* **tool:** 優化 myglob 內部邏輯並提取共用輔助函式 ([8da0231](https://github.com/bluelovers/opencode-plugin-extra/commit/8da0231138fd349040ce5f7684b1de5d92087d28))
* **tool:** 重構 myglob 搜尋邏輯並優化參數標準化流程 ([830e792](https://github.com/bluelovers/opencode-plugin-extra/commit/830e792c73002bd7bf2570a354ab276aff2874ed))
* **tool:** 優化非同步檔案操作與配置解析的型別安全性 ([82418a6](https://github.com/bluelovers/opencode-plugin-extra/commit/82418a67e9a5693c9fd26da32bcae4038caad97f))
* **tools:** 強化工具中繼資料型別定義與結構化 ([8a9588c](https://github.com/bluelovers/opencode-plugin-extra/commit/8a9588cd967063a5bb6d3c4900a8e6ec0d57c15a))


### 📚　Documentation

* 更新開發規範與新增工具建立指南 ([1891fd9](https://github.com/bluelovers/opencode-plugin-extra/commit/1891fd983579b4812bcabfbea21dc8ec5bdc09c4))
* **agents:** 移除關於執行方式參照與編譯錯誤處理的說明 ([32a966a](https://github.com/bluelovers/opencode-plugin-extra/commit/32a966a124b180655da268f2c298effb8f2917fc))


### 💎　Styles

* **core:** 優化程式碼格式與排版一致性 ([618d8ec](https://github.com/bluelovers/opencode-plugin-extra/commit/618d8ec07f9b6624a4400c85f757dc59bd19e7ee))


### 🚨　Tests

* **mygrep:** 新增 mygrep 搜尋功能測試與測試資料 ([6279cc7](https://github.com/bluelovers/opencode-plugin-extra/commit/6279cc736d2f539055f4d9434ca3f27f823bd22a))
* **test:** 優化單元測試斷言方式並解決跨平台路徑問題 ([4694818](https://github.com/bluelovers/opencode-plugin-extra/commit/469481828e520417df8a19a8a6769c9bcbe24281))


### 🛠　Build System

* update build ([e34ed52](https://github.com/bluelovers/opencode-plugin-extra/commit/e34ed52e827de1b0de2ae4085495e4339e6f3529))
* update build ([d3e453d](https://github.com/bluelovers/opencode-plugin-extra/commit/d3e453d79ff476de9004d0393c339021efbfc8ea))
* **config:** 更新專案構建配置與模組導出規範 ([a3ddc8b](https://github.com/bluelovers/opencode-plugin-extra/commit/a3ddc8b4a94ece2c9bdfb9684ded6fa82ccccee3))
* **deps:** 新增 upath2 依賴並優化測試環境配置 ([8283fb2](https://github.com/bluelovers/opencode-plugin-extra/commit/8283fb20901c58aaeada4a4650b377c5ae680b07))
* **dist:** 更新編譯產物與依賴引用結構 ([9080f77](https://github.com/bluelovers/opencode-plugin-extra/commit/9080f77b35c77dabfccb5a52970b53510bb73cb6))
* **test:** 更新測試指令以包含 tsc 檢查 ([0e3b269](https://github.com/bluelovers/opencode-plugin-extra/commit/0e3b269e50203a0621876cc2890565913d971b40))


### ♻️　Chores

* **scripts:** 修改 build 指令以整合 tsdx 構建流程 ([06d6932](https://github.com/bluelovers/opencode-plugin-extra/commit/06d6932cf5c01ac666647c86dfc470c049e8c18e))


### 🔖　Miscellaneous

* . ([715ee89](https://github.com/bluelovers/opencode-plugin-extra/commit/715ee894551e9fd9937eb38e1694932bd323658d))
* . ([505948b](https://github.com/bluelovers/opencode-plugin-extra/commit/505948ba365d83f5c7173c56099687f995c78baf))
* . ([8e6e196](https://github.com/bluelovers/opencode-plugin-extra/commit/8e6e196d77b511556b10e771b4bb883ac22250f8))
* . ([618a6c0](https://github.com/bluelovers/opencode-plugin-extra/commit/618a6c05d9ca70db3b382c7bba91c9f0787ae1cf))
* . ([8dec64f](https://github.com/bluelovers/opencode-plugin-extra/commit/8dec64fa45f14068470bc0fa912dd16c7eb38826))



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
