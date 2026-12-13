import path from "node:path"

/**
 * 判斷目標路徑 (Target Path) 是否落在 Location 目錄之外，
 * 據以觸發外部目錄授權 (External Directory Authorization)；完全位於目錄內時回傳 `false`。
 */
export const isOutsideLocation = (target: string, location: string): boolean =>
{
	const relative = path.relative(location, target)
	return relative !== "" && (relative.startsWith("..") || path.isAbsolute(relative))
}
