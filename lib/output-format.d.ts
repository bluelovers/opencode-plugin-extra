import type { IPermissionRule } from "./effective-value/effective-value.js";
/**
 * 拒絕觸發狀態 (Rejection Trigger)：
 * 指出 `permission.assert` 的拒絕由哪種權限評估效果 (Permission Effect) 觸發。
 *
 * `ASK` / `DENY` 沿用權限系統的效果詞彙；`UNKNOWN` 用於評估觀察缺席時的回報。
 */
export declare enum EnumRejectionTrigger {
    /** 使用者在 ask 提示上拒絕 */
    ASK = "ask",
    /** deny 規則直接命中 */
    DENY = "deny",
    /** 無可對照的評估觀察 (Permission Observation) */
    UNKNOWN = "unknown"
}
/**
 * 輸出格式 (Output Format)：控制回傳文字 (Content) 的排列方式。
 *
 * `REPORT` 為結構化報告 (Structured Report)，附搜尋目錄、分隔線與總數；
 * `LIST` 為純路徑清單 (Plain Path List)，絕對路徑逐行排列，便於機器直接解析。
 */
export declare enum EnumOutputFormat {
    /** 結構化報告 (Structured Report) */
    REPORT = "report",
    /** 純路徑清單 (Plain Path List) */
    LIST = "list"
}
/**
 * 將路徑轉為相對 base 的正斜線形式 (Posix Relative Path)：
 * 樣式比對與輸出共用同一套路徑正規化，避免平台分隔符差異各自處理。
 */
export declare const toPosixRelative: (base: string, target: string) => string;
/**
 * 訊息文案 (Message Text)：標頭、行標籤與內容模板集中於此，
 * 組裝函式與測試斷言一律引用同一份定義，文案調整只需修改此處。
 */
export declare const MESSAGE_TEXT: {
    readonly rejection: {
        headline: {
            ask: string;
            deny: string;
            unknown: string;
        };
        action: string;
        resources: string;
        rules: string;
        reason: string;
        feedback: string;
        effective: string;
    };
    readonly search: {
        readonly separator: "---";
        readonly noFiles: "No files found";
        readonly total: (count: number) => string;
        readonly truncated: (count: number) => string;
    };
};
/** 拒絕訊息輸入 (Rejection Message Input)：權限拒絕的各項事實，由呼叫端收斂後交給純函式組裝 */
export interface IRejectionMessageInput {
    /** 拒絕觸發狀態 (Rejection Trigger) */
    readonly trigger: EnumRejectionTrigger;
    /** 被評估的動作 (Action) */
    readonly action: string;
    /** 被評估的資源 (Resource) */
    readonly resources: readonly string[];
    /** 收斂出的命中規則 (Matched Rule) */
    readonly rules: readonly IPermissionRule[];
    /** 拒絕原因 (Reason)；deny 的 `BlockedError` 提供 */
    readonly reason?: string;
    /** 使用者在 ask 提示上輸入的回饋 (Feedback) */
    readonly feedback?: string;
    /** 權限評估效果 (Effect) */
    readonly effective: string;
}
/**
 * 組裝權限拒絕訊息 (Rejection Message)：
 * 訊息只保留標頭與可修正欄位 (Actionable Field)，觸發方式由標頭表達，
 * 層級求值 (Layered Evaluation) 細節留在呼叫端的 metadata，避免重複資訊淹沒拒絕重點。
 * 純函式、輸出僅由輸入決定，可直接以快照測試 (Snapshot Test) 比對。
 */
export declare const formatRejectionMessage: (input: IRejectionMessageInput) => string;
/** 搜尋內容輸入 (Search Content Input)：一次搜尋結果的排列素材，路徑皆為絕對路徑 (Absolute Path) */
export interface ISearchContentInput {
    /** 搜尋根目錄 (Root)：相對路徑以其為基準計算 */
    readonly root: string;
    /** 符合項目的絕對路徑 (Absolute Path)；由呼叫端排序後傳入 */
    readonly paths: readonly string[];
    /** 是否被上限截斷 (Truncated) */
    readonly truncated: boolean;
    /** 輸出格式 (Output Format) */
    readonly format: EnumOutputFormat;
}
/**
 * 組裝搜尋結果內容 (Search Content)：
 * 純函式、輸出僅由輸入決定，可直接以快照測試 (Snapshot Test) 比對。
 */
export declare const formatSearchContent: (input: ISearchContentInput) => string;
