/**
 * `myglob` 輸出格式化 (Output Formatting)：
 * 拒絕訊息與搜尋內容的純函式 (Pure Function) 組裝，不相依權限系統與檔案系統，
 * 輸出完全由輸入決定，供快照測試 (Snapshot Test) 直接比對。
 */
import path from "node:path"
import type { IPermissionRule } from "./effective-value/effective-value.js"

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

/**
 * 輸出格式 (Output Format)：控制回傳文字 (Content) 的排列方式。
 *
 * `REPORT` 為結構化報告 (Structured Report)，附搜尋目錄、分隔線與總數；
 * `LIST` 為純路徑清單 (Plain Path List)，絕對路徑逐行排列，便於機器直接解析。
 */
export enum EnumOutputFormat
{
	/** 結構化報告 (Structured Report) */
	REPORT = "report",
	/** 純路徑清單 (Plain Path List) */
	LIST = "list",
}

/**
 * 將路徑轉為相對 base 的正斜線形式 (Posix Relative Path)：
 * 樣式比對與輸出共用同一套路徑正規化，避免平台分隔符差異各自處理。
 */
export const toPosixRelative = (base: string, target: string): string =>
	path.relative(base, target).split(path.sep).join("/")

/**
 * 訊息文案 (Message Text)：標頭、行標籤與內容模板集中於此，
 * 組裝函式與測試斷言一律引用同一份定義，文案調整只需修改此處。
 */
export const MESSAGE_TEXT =
{
	rejection:
	{
		headline:
		{
			ask: "permission ask rejected.",
			deny: "denied by rule.",
			unknown: "permission not allowed.",
		},
		action: "action",
		resources: "resources",
		rules: "rules",
		reason: "reason",
		feedback: "feedback",
		effective: "effective",
	} satisfies Record<keyof Omit<IRejectionMessageInput, 'trigger'>, string & {}> & { headline: Record<EnumRejectionTrigger, string> },
	search:
	{
		separator: "---",
		noFiles: "No files found",
		total: (count: number): string => `(total: ${count} files)`,
		truncated: (count: number): string =>
			`(Results are truncated: showing first ${count} results. Consider using a more specific path or pattern.)`,
	},
} as const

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
 * 組裝權限拒絕訊息 (Rejection Message)：
 * 訊息只保留標頭與可修正欄位 (Actionable Field)，觸發方式由標頭表達，
 * 層級求值 (Layered Evaluation) 細節留在呼叫端的 metadata，避免重複資訊淹沒拒絕重點。
 * 純函式、輸出僅由輸入決定，可直接以快照測試 (Snapshot Test) 比對。
 */
export const formatRejectionMessage = (input: IRejectionMessageInput): string =>
{
	/** 標頭只標示拒絕種類，動作細節交給隨後的 `action` 行，避免同資訊出現兩次 */
	const headline =
		input.trigger === EnumRejectionTrigger.ASK
			? MESSAGE_TEXT.rejection.headline.ask
			: input.trigger === EnumRejectionTrigger.DENY
				? MESSAGE_TEXT.rejection.headline.deny
				: MESSAGE_TEXT.rejection.headline.unknown

	const lines = [
		headline,
		`${MESSAGE_TEXT.rejection.action}: ${input.action}`,
		`${MESSAGE_TEXT.rejection.resources}: ${JSON.stringify(input.resources)}`,
	]
	if (input.trigger === EnumRejectionTrigger.DENY)
	{
		if (input.rules.length > 0) lines.push(`${MESSAGE_TEXT.rejection.rules}: ${JSON.stringify(input.rules)}`)
		/** 拒絕原因回答「哪條規則擋下」，非 deny 不呈現 */
		if (input.reason) lines.push(`${MESSAGE_TEXT.rejection.reason}: ${input.reason}`)
	}
	/** 使用者回饋回答「要怎麼改」，不因訊息瘦身而捨棄 */
	if (input.feedback) lines.push(`${MESSAGE_TEXT.rejection.feedback}: ${input.feedback}`)
	/** 未知拒絕沒有規則可指認，評估效果是僅存的線索 */
	if (input.trigger === EnumRejectionTrigger.UNKNOWN) lines.push(`${MESSAGE_TEXT.rejection.effective}: ${input.effective}`)
	return lines.join("\n")
}

/** 搜尋內容輸入 (Search Content Input)：一次搜尋結果的排列素材，路徑皆為絕對路徑 (Absolute Path) */
export interface ISearchContentInput
{
	/** 搜尋根目錄 (Root)：相對路徑以其為基準計算 */
	readonly root: string
	/** 符合項目的絕對路徑 (Absolute Path)；由呼叫端排序後傳入 */
	readonly paths: readonly string[]
	/** 是否被上限截斷 (Truncated) */
	readonly truncated: boolean
	/** 輸出格式 (Output Format) */
	readonly format: EnumOutputFormat
}

/**
 * 組裝搜尋結果內容 (Search Content)：
 * 純函式、輸出僅由輸入決定，可直接以快照測試 (Snapshot Test) 比對。
 */
export const formatSearchContent = (input: ISearchContentInput): string =>
{
	const relative = input.paths.map((absolute) => toPosixRelative(input.root, absolute))
	/**
	 * 內容 (Content) 排列依輸出格式 (Output Format) 分流：
	 * `report` 為搜尋目錄 (Cwd)、分隔線與相對 Cwd 的正斜線路徑 (Posix Relative Path)，
	 * 總檔案數 (Total) 僅在未截斷時以括號 (Parentheses) 包覆附加，標示其不屬路徑清單；
	 * `list` 為絕對路徑 (Absolute Path) 逐行排列且不附加總數，維持清單可直接解析。
	 * 截斷 (Truncated) 訊息兩格式皆保留，讓呼叫端得知結果不完整；
	 * 無符合項目時兩格式皆顯示 `No files found`，與內建 glob 的零結果訊息一致。
	 */
	const lines: string[] =
		input.format === EnumOutputFormat.LIST
			? input.paths.map((absolute) => absolute.split(path.sep).join("/"))
			: [
				input.root.split(path.sep).join("/"),
				MESSAGE_TEXT.search.separator,
				...relative,
			]
	if (input.truncated)
	{
		lines.push("", MESSAGE_TEXT.search.truncated(relative.length))
	} else if (relative.length === 0)
	{
		lines.push(MESSAGE_TEXT.search.noFiles)
	} else if (input.format !== EnumOutputFormat.LIST)
	{
		lines.push(MESSAGE_TEXT.search.total(relative.length))
	}
	return lines.join("\n")
}
