/// <reference types="node" />
import { describe, test } from "node:test"
import { EnumOutputFormat, formatSearchContent, MESSAGE_TEXT } from "../lib/output-format.js"

const TEST_FIXTURES =
	{
		populatedReport:
			{
				root: "/project",
				paths: ["/project/src/a.ts", "/project/src/b.ts"],
				truncated: false,
				format: EnumOutputFormat.REPORT,
			},
		emptyReport:
			{
				root: "/project",
				paths: [] as string[],
				truncated: false,
				format: EnumOutputFormat.REPORT,
			},
		plainList:
			{
				root: "/project",
				paths: ["/project/src/a.ts", "/project/src/b.ts"],
				truncated: false,
				format: EnumOutputFormat.LIST,
			},
		truncatedReport:
			{
				root: "/project",
				paths: ["/project/src/a.ts"],
				truncated: true,
				format: EnumOutputFormat.REPORT,
			},
	}

describe("formatSearchContent", () =>
{
	test("report output starts with the search root and reports the total", (t: test.TestContext) =>
	{
		const content = formatSearchContent(TEST_FIXTURES.populatedReport)
		t.assert.strictEqual(content.split("\n")[0], TEST_FIXTURES.populatedReport.root)
		t.assert.ok(content.includes(MESSAGE_TEXT.search.total(TEST_FIXTURES.populatedReport.paths.length)))
		t.assert.snapshot(content)
	})

	test("report output says No files found when nothing matches", (t: test.TestContext) =>
	{
		const content = formatSearchContent(TEST_FIXTURES.emptyReport)
		t.assert.ok(content.endsWith(MESSAGE_TEXT.search.noFiles))
		t.assert.strictEqual(content.split("\n").length, 3)
		t.assert.snapshot(content)
	})

	test("list output contains only absolute paths without decoration", (t: test.TestContext) =>
	{
		const content = formatSearchContent(TEST_FIXTURES.plainList)
		t.assert.ok(!content.includes(MESSAGE_TEXT.search.separator))
		t.assert.strictEqual(content.split("\n").length, 2)
		t.assert.snapshot(content)
	})

	test("truncated report appends the truncation notice instead of a total", (t: test.TestContext) =>
	{
		const content = formatSearchContent(TEST_FIXTURES.truncatedReport)
		t.assert.ok(content.endsWith(MESSAGE_TEXT.search.truncated(TEST_FIXTURES.truncatedReport.paths.length)))
		t.assert.strictEqual(content.split("\n").length, 5)
		t.assert.snapshot(content)
	})
})
