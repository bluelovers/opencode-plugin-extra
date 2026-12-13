import type { Session } from '@opencode/schema/session';
import { Agent } from '@opencode/plugin';
import { asRecordEnsure, IPermissionRule, normalizePermissionRules } from '@/effective-value/effective-value';
import type { IOpenCodeToolError } from '@/types/opencode';

/**
 * 拒絕觸發狀態 (Rejection Trigger)：
 * 指出 `permission.assert` 的拒絕由哪種權限評估效果 (Permission Effect) 觸發。
 *
 * `ASK` / `DENY` 沿用權限系統的效果詞彙；`UNKNOWN` 用於評估觀察缺席時的回報。
 */
export enum EnumRejectionTrigger
{
	/** 使用者在 ask 提示上拒絕 */
	ASK = "ask",
	/** deny 規則直接命中 */
	DENY = "deny",
	/** 無可對照的評估觀察 (Permission Observation) */
	UNKNOWN = "unknown",
}

/** 拒絕訊息輸入 (Rejection Message Input)：權限拒絕的各項事實，由呼叫端收斂後交給純函式組裝 */
export interface IRejectionMessageInput
{
	/** 拒絕觸發狀態 (Rejection Trigger) */
	readonly trigger: EnumRejectionTrigger
	/** 被評估的動作 (Action) */
	readonly action: string
	/** 被評估的資源 (Resource) */
	readonly resources: readonly string[]
	/** 收斂出的命中規則 (Matched Rule) */
	readonly rules: readonly IPermissionRule[]
	/** 拒絕原因 (Reason)；deny 的 `BlockedError` 提供 */
	readonly reason?: string
	/** 使用者在 ask 提示上輸入的回饋 (Feedback) */
	readonly feedback?: string
	/** 權限評估效果 (Effect) */
	readonly effective: string
}

/**
 * 拒絕命中資訊 (Rejection Evidence)：供拒絕訊息標示命中的規則與判定結果。
 * `rules` / `reason` / `feedback` 與拒絕訊息輸入同源，欄位宣告交由 `IRejectionMessageInput` 承接。
 */
export interface IRejectionEvidence extends Pick<IRejectionMessageInput, "rules" | "reason" | "feedback">
{
	/** 最外層拒絕訊息 (Message)；`reason` 缺席時作為拒絕原因的備位來源 */
	readonly message?: string
}

/** 權限評估觀察 (Permission Observation)：記錄某次呼叫的評估效果，用以指出 ask 由哪次評估觸發 */
export interface IPermissionObservation
{
	/** 評估效果 (Effect)：權限系統回報的原始值 */
	readonly effect: string
}

/** 權限脈絡 (Permission Context)：一次拒絕說明所屬的 session 與 agent */
export interface IPermissionContext
{
	readonly sessionID: Session.ID
	readonly agent: Agent.ID
}

/**
 * 從 `permission.assert` 拒絕時拋出的 `Tool.Error` 提取命中資訊：
 * deny 的 `BlockedError` 會把 `rules` 與 `reason` 掛在 `Tool.Error.error`，
 * ask 被拒絕且附回饋時則是 `CorrectedError.feedback`，由 host 複製到最外層訊息。
 */
export const readEvidence = (error: IOpenCodeToolError): IRejectionEvidence =>
{
	const detail = asRecordEnsure<IRejectionEvidence>(error.error)
	/** host 可能把規則直接掛在最外層訊息，`IOpenCodeToolError` 未宣告此欄位，須防禦性取值 */
	const outerRules = asRecordEnsure<{ readonly rules?: unknown }>(error)["rules"]
	return {
		rules: normalizePermissionRules(detail["rules"] ?? outerRules),
		reason: typeof detail["reason"] === "string" ? detail["reason"] : undefined,
		message: error.message,
		feedback: typeof detail["feedback"] === "string" ? detail["feedback"] : undefined,
	} as IRejectionEvidence
}
