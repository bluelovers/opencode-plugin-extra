/// <reference types="node" />
import { describe, test } from "node:test"
import path from "node:path"
import {
	formatDirectoryContent,
	formatFileContent,
	listDirectoryNames,
	normalizeReadOptions,
	resolveDirectoryPage,
	resolveTextPage,
	toTextLines,
} from "../lib/tool/myread/paging.js"
import {
	DEFAULT_READ_LIMIT,
	EXCERPT_CHARS,
	MAX_READ_BYTES,
} from "../lib/types/opencode-const.js"

describe("normalizeReadOptions", () =>
{
	test("defaults offset to 1 and limit to the page maximum", (t: test.TestContext) =>
	{
		const options = normalizeReadOptions({ path: "a.txt" })
		t.assert.strictEqual(options.offset, 1)
		t.assert.strictEqual(options.limit, DEFAULT_READ_LIMIT)
		t.assert.snapshot(options)
	})

	test("keeps negative offsets and rejects zero-floored offsets", (t: test.TestContext) =>
	{
		t.assert.strictEqual(normalizeReadOptions({ path: "a.txt", offset: -3 }).offset, -3)
		t.assert.strictEqual(normalizeReadOptions({ path: "a.txt", offset: 0 }).offset, 1)
		t.assert.strictEqual(normalizeReadOptions({ path: "a.txt", offset: 0.5 }).offset, 1)
	})

	test("rejects limits below 1 and floors fractional limits", (t: test.TestContext) =>
	{
		t.assert.strictEqual(normalizeReadOptions({ path: "a.txt", limit: 0.5 }).limit, DEFAULT_READ_LIMIT)
		t.assert.strictEqual(normalizeReadOptions({ path: "a.txt", limit: 1.5 }).limit, 1)
	})
})

describe("toTextLines", () =>
{
	test("strips a leading BOM and splits CRLF lines", (t: test.TestContext) =>
	{
		t.assert.deepStrictEqual(toTextLines("\uFEFFa\r\nb\r\n"), ["a", "b"])
	})

	test("keeps the last line when the file has no trailing newline", (t: test.TestContext) =>
	{
		t.assert.deepStrictEqual(toTextLines("a\nb"), ["a", "b"])
	})
})

describe("resolveTextPage", () =>
{
	const tenLines = Array.from({ length: 10 }, (_, index) => `line ${index + 1}`)

	test("cuts the page at the line budget and points next at the following line", (t: test.TestContext) =>
	{
		const page = resolveTextPage(tenLines, 1, 5, "a.txt")
		t.assert.strictEqual(page.selected.length, 5)
		t.assert.strictEqual(page.next, 6)
		t.assert.strictEqual(page.pastEndLines, undefined)
		t.assert.snapshot(page)
	})

	test("omits next when the page reaches the end of the file", (t: test.TestContext) =>
	{
		const page = resolveTextPage(tenLines, 6, 5, "a.txt")
		t.assert.strictEqual(page.selected.length, 5)
		t.assert.strictEqual(page.next, undefined)
		t.assert.snapshot(page)
	})

	test("reads the tail when the offset is negative", (t: test.TestContext) =>
	{
		const page = resolveTextPage(tenLines, -1, 3, "a.txt")
		t.assert.strictEqual(page.start, 8)
		t.assert.deepStrictEqual(page.selected, ["line 8", "line 9", "line 10"])
		t.assert.strictEqual(page.pastEndLines, undefined)
		t.assert.snapshot(page)
	})

	test("reports the file length when the offset is past the end", (t: test.TestContext) =>
	{
		const page = resolveTextPage(tenLines, 99, 5, "a.txt")
		t.assert.strictEqual(page.start, 6)
		t.assert.strictEqual(page.pastEndLines, 10)
		t.assert.strictEqual(page.selected.length, 5)
		t.assert.snapshot(page)
	})

	test("cuts the page at the byte budget", (t: test.TestContext) =>
	{
		const fat = ["a".repeat(MAX_READ_BYTES - 1), "b".repeat(100)]
		const page = resolveTextPage(fat, 1, 2000, "a.txt")
		t.assert.strictEqual(page.selected.length, 1)
		t.assert.strictEqual(page.next, 2)
		t.assert.snapshot(page)
	})

	test("excerpts an oversized line and skips it on the next page", (t: test.TestContext) =>
	{
		const page = resolveTextPage(["x".repeat(MAX_READ_BYTES + 1)], 1, 10, "a.txt")
		t.assert.strictEqual(page.selected[0]?.length, EXCERPT_CHARS)
		t.assert.strictEqual(page.oversized, true)
		t.assert.strictEqual(page.next, 2)
		t.assert.snapshot(page)
	})

	test("rejects binary content that reaches the page", (t: test.TestContext) =>
	{
		t.assert.throws(() => resolveTextPage(["a\u0000b"], 1, 10, "a.txt"), /File is binary: a\.txt/)
	})
})

describe("resolveDirectoryPage", () =>
{
	const names = ["a", "b", "c", "d", "e"]

	test("points next at the first unread entry while entries remain", (t: test.TestContext) =>
	{
		const page = resolveDirectoryPage(names, 1, 2)
		t.assert.deepStrictEqual(page.selected, ["a", "b"])
		t.assert.strictEqual(page.next, 3)
		t.assert.snapshot(page)
	})

	test("omits next on the final page", (t: test.TestContext) =>
	{
		const page = resolveDirectoryPage(names, 4, 2)
		t.assert.deepStrictEqual(page.selected, ["d", "e"])
		t.assert.strictEqual(page.next, undefined)
		t.assert.snapshot(page)
	})

	test("clamps a negative offset to the first entry", (t: test.TestContext) =>
	{
		const page = resolveDirectoryPage(names, -3, 2)
		t.assert.strictEqual(page.start, 1)
		t.assert.deepStrictEqual(page.selected, ["a", "b"])
		t.assert.snapshot(page)
	})
})

describe("listDirectoryNames", () =>
{
	const entry = (name: string, isDir: boolean) => ({ name, isDirectory: () => isDir })

	test("lists directories first and sorts each group by name", (t: test.TestContext) =>
	{
		const names = listDirectoryNames([
			entry("b.txt", false),
			entry("a", true),
			entry("a.txt", false),
			entry("c", true),
		])
		t.assert.deepStrictEqual(names, [`a${path.sep}`, `c${path.sep}`, "a.txt", "b.txt"])
		/** 快照以正斜線標準化：平台分隔符屬環境差異，不應造成跨環境快照變動 */
		t.assert.snapshot(names.map((name) => name.split(path.sep).join("/")))
	})
})

describe("formatFileContent", () =>
{
	test("renders the range header, line prefixes, and truncation notice", (t: test.TestContext) =>
	{
		const content = formatFileContent("src/a.ts", 3, ["x", "y"], { next: 5 })
		t.assert.match(content, /^Read file src\/a\.ts, lines 3-4/)
		t.assert.match(content, /\n3: x\n4: y\n/)
		t.assert.match(content, /\[Output truncated\. Continue reading with offset: 5\]$/)
		t.assert.snapshot(content)
	})

	test("reports the file length after a past-end tail read", (t: test.TestContext) =>
	{
		const content = formatFileContent("src/a.ts", 8, ["x"], { pastEndLines: 10 })
		t.assert.strictEqual(content.split("\n")[1], "(offset is past the end; the file has 10 lines)")
		t.assert.snapshot(content)
	})
})

describe("formatDirectoryContent", () =>
{
	test("lists entries under the range header with the shared notice", (t: test.TestContext) =>
	{
		const content = formatDirectoryContent("src", 1, ["a/", "b.txt"], 3)
		t.assert.match(content, /^Read directory src, entries 1-2/)
		t.assert.match(content, /\na\/\nb\.txt\n/)
		t.assert.match(content, /\[Output truncated\. Continue reading with offset: 3\]$/)
		t.assert.snapshot(content)
	})
})
