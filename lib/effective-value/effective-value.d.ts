/**
 * 設定生效值 (Effective Config Value) 的求值邏輯。
 *
 * 設定的載入結果是一份由低到高優先序排好的文件清單 (Config Entry List)，
 * 並不存在合併後的單一物件；因此不同欄位必須各自決定求值順序：
 * 頂層 key 取最後定義者，政策 (Policy) 則由最早載入者先求值。
 */
/** 權限效果 (Permission Effect)：`deny` 最強、`ask` 次之、`allow` 最弱 */
export type IPermissionEffect = "allow" | "ask" | "deny";
/** 權限規則 (Permission Rule)：與核心的 `Permission.Rule` 結構等價 */
export interface IPermissionRule {
    /** 規則套用的動作 (Action)；萬用字元樣式允許 `*` */
    readonly action: string;
    /** 規則比對的資源樣式 (Resource Pattern)；`*` 可跨越任意分隔字元 */
    readonly resource: string;
    /** 規則的判定結果 (Effect) */
    readonly effect: IPermissionEffect;
}
/** 設定文件的內容 (Config Info)：頂層欄位以索引屬性承接，求值方式由各欄位自行決定 */
export interface IConfigInfo {
    /** 工具權限規則 (Tool Permission Rules)，依載入序疊加 */
    readonly permissions?: IPermissionRule[];
    /** 存取政策 (Access Policies)，由最早載入者先求值 */
    readonly policies?: readonly unknown[];
    readonly [key: string]: unknown;
}
/** 設定文件 (Config Document)：單一路徑上的一份設定 */
export interface IConfigDocument {
    readonly type: "document";
    readonly path?: string;
    readonly info: IConfigInfo;
}
/** 設定目錄來源 (Discovery Source)：僅標示位置，不參與任何求值 */
export interface IConfigDirectory {
    readonly type: "directory";
    readonly path: string;
}
/** 設定條目 (Config Entry)：呼叫端須以由低到高優先序提供 */
export type IConfigEntry = IConfigDocument | IConfigDirectory;
/** 規則所屬的權限層 (Permission Layer)：由低到高為 agent → 設定 → session */
export type IPermissionLayer = "agent" | "config" | "session" | "saved";
/** 單一資源的求值結果 (Permission Verdict) */
export interface IPermissionVerdict {
    /** 本次求值的資源 (Resource) */
    readonly resource: string;
    /** 判定效果 (Effect)；無規則命中時為 `ask` */
    readonly effect: IPermissionEffect;
    /** 命中的規則 (Matched Rule)；未命中時省略 */
    readonly rule?: IPermissionRule;
    /** 命中規則所屬的層 (Layer)；未命中時省略 */
    readonly layer?: IPermissionLayer;
}
/** 一次多資源求值的彙整結果 (Permission Evaluation) */
export interface IPermissionEvaluation {
    /** 依 `deny > ask > allow` 合併後的整體效果 */
    readonly effect: IPermissionEffect;
    /** 逐資源的判定；資源為空時亦為空 */
    readonly verdicts: readonly IPermissionVerdict[];
}
/** 權限規則的分層 (Permission Layers)：由低到高為 agent → 設定 → session */
export interface IPermissionLayers {
    readonly agent?: readonly IPermissionRule[];
    readonly config?: readonly IPermissionRule[];
    readonly session?: readonly IPermissionRule[];
    /** saved「Always Allow」只用來決定 `ask`，不覆寫已得的 `deny` 與 `allow` */
    readonly saved?: readonly IPermissionRule[];
}
/** 求值選項 (Evaluate Options)：大小寫行為可由呼叫端覆寫 */
export interface IPermissionEvaluateOptions {
    /** 是否忽略大小寫；未指定時依動作與平台推定 */
    readonly caseInsensitive?: boolean;
}
/**
 * 將未知值收斂為物件 (Record)，供外部回傳值的防禦性取值使用：
 * 型別參數指名欲讀取的欄位形狀，索引即取得對應欄位型別；
 * 未指名時以 `Record<string, unknown>` 回傳，取值一律為 `unknown`，由呼叫端再行收窄。
 */
export declare function asRecordEnsure<const T extends object = Record<string, unknown>>(value: unknown | T): T;
/**
 * 將未知形狀的規則清單收斂為權限規則 (Permission Rule)：
 * 缺少資源時視為 `*`，效果無法辨識的項目直接略過，
 * 使上游來源的形狀差異不會中斷整次求值。
 */
export declare function normalizePermissionRules(value: unknown): IPermissionRule[];
/**
 * 匯整可讀的權限層 (Readable Permission Layers)：
 * agent 與 session 來源各自以回呼 (Reader) 遲延讀取，
 * 任一來源不可讀或對應不到 agent 時該層缺席，只損失求值精度、不中斷求值。
 * 缺席層的頂替（設定層或省略）屬各工具的決策，留在呼叫端。
 */
export declare function readPermissionLayers(readAgentList: () => Promise<unknown>, agentId: string, readSession: () => Promise<unknown>): Promise<IPermissionLayers>;
/**
 * 取得頂層 key 的生效值 (Effective Top-Level Value)：
 * 由低到高優先序掃描，最後一個定義該 key 的文件勝出。
 * 值為 `undefined` 的文件不參與，目錄來源 (Discovery Source) 一律略過。
 */
export declare function effectiveTopLevelKey<K extends keyof IConfigInfo>(entries: readonly IConfigEntry[], key: K): IConfigInfo[K] | undefined;
/** 依序解析多個頂層 key，回傳與輸入同鍵的結果 (Effective Top-Level Values) */
export declare function effectiveTopLevelKeys<K extends keyof IConfigInfo>(entries: readonly IConfigEntry[], keys: readonly K[]): Record<K, IConfigInfo[K] | undefined>;
/**
 * 收集所有設定文件的 `permissions` 規則 (Configured Permission Rules)：
 * 維持載入序而非取最後一份，因為權限以最後命中者勝出 (Last-Match-Wins)，
 * 全部規則都必須留在規則集裡才不會丟失被覆寫前的判定。
 */
export declare function configPermissionRules(entries: readonly IConfigEntry[]): IPermissionRule[];
/**
 * 取得政策的求值序 (Policy Evaluation Order)：
 * 維持載入序（由低到高），最早載入者先求值，
 * 因此清單前端的 managed 政策優於所有檔案層政策。
 * 這與頂層 key 的「最後定義者勝出」方向相反。
 */
export declare function effectivePolicies(entries: readonly IConfigEntry[]): readonly unknown[];
/**
 * 求值一次權限請求 (Effective Permission)：
 * 逐資源判定後以 `deny > ask > allow` 合併，
 * 與核心的多資源判定保持一致。
 */
export declare function effectivePermission(layers: IPermissionLayers, action: string, resources: readonly string[], options?: IPermissionEvaluateOptions): IPermissionEvaluation;
/**
 * 將單一資源的求值結果排成一行 (Permission Verdict Line)：
 * 標出所屬層 (Layer) 與命中規則 (Matched Rule)，未命中規則時省略該尾段。
 */
export declare function formatPermissionVerdict(verdict: IPermissionVerdict): string;
