import { Tool } from "@opencode/schema/tool"
import type { IPermissionRule } from "../effective-value/effective-value.js"
import { effectivePermission, readPermissionLayers } from "../effective-value/effective-value.js"
import { formatRejectionMessage } from "../output-format.js"
import type {
	IOpenCodePluginContext,
	IOpenCodeToolContext,
	IOpenCodeToolError,
} from "../types/opencode.js"
import {
	EnumRejectionTrigger,
	type IPermissionObservation,
	readEvidence,
} from "@/types/opencode-permission"
import { isToolError } from "@/opencode/error"
import { createGlobMatcher } from "@/util/matcher"
import { IOpenCodePermissionActionName } from '@/types/opencode-const.js'

/**
 * 權限評估請求 (Permission Authorize Input)：
 * `context` 提供評估所需的 session / agent / tool 識別，其餘欄位對應 `permission.assert` 的同名輸入。
 */
export interface IPermissionAuthorizeInput<Metadata extends Record<string, unknown> = Record<string, unknown>>
{
	/** 本次工具呼叫的執行脈絡 (Execute Context) */
	readonly context: IOpenCodeToolContext
	/** 要評估的權限動作 (Permission Action) */
	readonly action: IOpenCodePermissionActionName
	/** 動作所指向的資源 (Resource) */
	readonly resources: readonly string[]
	/** 評估通過時一併儲存的規則 (Save) */
	readonly save?: readonly string[]
	/** 供評估記錄的呼叫中繼資料 (Metadata) */
	readonly metadata?: Metadata
}

/**
 * 判斷規則是否命中本次請求：以 `createGlobMatcher` 與搜尋樣式共用同一套比對語意。
 * 僅用於產出拒絕說明，真正的授權判定始終交由 `permission.assert`。
 */
const ruleMatches = (rule: IPermissionRule, action: string, resources: readonly string[]): boolean =>
{
	if (rule.action !== action && rule.action !== "*") return false
	const matcher = createGlobMatcher(rule.resource)
	return resources.some((resource) => matcher(resource))
}

/**
 * 建立工具共用的權限評估器 (Permission Authorizer)：
 * 未通過評估時改以指出命中規則 (Matched Rule)、判定結果 (Effect) 與生效值所屬層 (Layer) 的
 * `Tool.Error` 回報，讓模型能據以修正路徑或請求授權，而不是盲目重試。
 *
 * `observations` 由外層的 `evaluate` 鉤子逐次寫入，用來指出 ask 是由哪次評估觸發；
 * 與工具定義共用同一份記錄，避免跨模組宣告可變全域。
 */
export const createPermissionAuthorizer = (
	ctx: IOpenCodePluginContext,
	observations: Map<string, IPermissionObservation>,
) =>
{
	/**
	 * 將權限拒絕轉為指出命中規則的 `Tool.Error`：
	 *
	 * 1. 拒絕錯誤自帶的 `rules` 優先採用，並再以本次資源收斂出真正命中的那一條；
	 * 2. 其餘候選由可見規則集與分層求值 (Layered Evaluation) 還原，
	 *    後者同時給出每個資源的生效值 (Effective Value) 與所屬層；
	 * 3. 規則來源全部不可讀時保留原始拒絕訊息，不讓說明流程覆蓋真實原因。
	 */
	const explainRejection = async (
		error: IOpenCodeToolError,
		observation: IPermissionObservation | undefined,
		action: string,
		resources: readonly string[],
		context: IPermissionAuthorizeInput["context"],
	): Promise<Tool.Error> =>
	{
		const evidence = readEvidence(error)
		/**
		 * 觸發狀態優先採評估回報的 ask / deny，其餘效果與觀察缺席時，
		 * 以回饋（ask 被拒）與命中規則（deny）推定，未預期字串不直接進訊息。
		 */
		const trigger: EnumRejectionTrigger =
			observation?.effect === EnumRejectionTrigger.ASK
				? EnumRejectionTrigger.ASK
				: observation?.effect === EnumRejectionTrigger.DENY
					? EnumRejectionTrigger.DENY
					: evidence.feedback
						? EnumRejectionTrigger.ASK
						: evidence.rules.length > 0
							? EnumRejectionTrigger.DENY
							: EnumRejectionTrigger.UNKNOWN

		/**
		 * 分層求值 (Layered Evaluation) 與可見規則集來自同一批來源，
		 * 因此生效值 (Effective Value) 與其所屬層可直接併入拒絕說明；
		 * 規則收斂仍以拒絕錯誤自帶的規則優先，其次才是本地比對與求值命中。
		 */
		const layers = await readPermissionLayers(
			() => ctx.agent.list(),
			String(context.agent),
			() => ctx.session.get({ sessionID: context.sessionID }),
		)
		const visible = [...(layers.agent ?? []), ...(layers.session ?? [])]
		const evaluation = effectivePermission(layers, action, resources)
		const verdictRules = evaluation.verdicts.flatMap((verdict) => (verdict.rule ? [verdict.rule] : []))

		let rules: readonly IPermissionRule[] = evidence.rules.filter((rule) => ruleMatches(rule, action, resources))
		if (rules.length === 0) rules = visible.filter((rule) => ruleMatches(rule, action, resources))
		if (rules.length === 0) rules = verdictRules
		if (rules.length === 0) rules = evidence.rules

		return new Tool.Error({
			message: formatRejectionMessage({
				trigger,
				action,
				resources,
				rules,
				reason: evidence.reason ?? evidence.message,
				feedback: evidence.feedback,
				effective: evaluation.effect,
			}),
			error: error.error,
			metadata: {
				action,
				resources: [...resources],
				trigger,
				rules: [...rules],
				effective: evaluation.effect,
				verdicts: [...evaluation.verdicts],
			},
		})
	}

	return async (input: IPermissionAuthorizeInput): Promise<void> =>
	{
		const { context, action, resources, save, metadata } = input
		const callID = String(context.id)
		observations.delete(callID)
		try
		{
			await ctx.permission.assert({
				sessionID: context.sessionID,
				agent: context.agent,
				source: { type: "tool", messageID: context.messageID, id: context.id },
				action,
				resources: [...resources],
				...(save ? { save: [...save] } : {}),
				metadata,
			})
		}
		catch (error)
		{
			/** 純拒絕 (Plain Rejection) 以 defect 傳遞並結束 step，必須原樣上拋 */
			if (!isToolError(error)) throw error
			throw await explainRejection(error, observations.get(callID), action, resources, context)
		}
	}
}
