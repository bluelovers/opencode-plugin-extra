/// <reference types="node" />
import { describe, test } from "node:test"
import { statSync } from "node:fs"
import path from "upath2"
import { __TEST_FIXTURES } from "./__root.js"
import {
	buildGrepResult,
	collectGrepMatches,
	createGrepMatcher,
	normalizeGrepOptions,
} from "../lib/tool/mygrep/search.js"
import { DEFAULT_SEARCH_LIMIT } from "../lib/types/opencode-const.js"

/** 使用者要求驗證的 look-ahead 樣式：內建 grep（ripgrep）會以 look-around 不支援而失敗 */
const LOOK_AHEAD_PATTERN = "^\\s*//(?!\\s*@ts-ignore|/\\s*<reference)"

/** 固定測試資料（唯讀）：test/fixtures/mygrep/，不於每次測試寫入 */
const __FIXTURE_ROOT = path.join(__TEST_FIXTURES, "mygrep")

describe("normalizeGrepOptions", () =>
{
	test("applies built-in defaults for unspecified fields", (t: test.TestContext) =>
	{
		const options = normalizeGrepOptions({ pattern: LOOK_AHEAD_PATTERN })
		t.assert.partialDeepStrictEqual(options, {
			path: ["."],
			caseSensitive: true,
			literal: false,
			limit: DEFAULT_SEARCH_LIMIT,
		})
	})

	test("treats literal undefined and null paths as unspecified", (t: test.TestContext) =>
	{
		t.assert.deepStrictEqual(normalizeGrepOptions({ pattern: "*", path: "undefined" }).path, ["."])
		t.assert.deepStrictEqual(normalizeGrepOptions({ pattern: "*", path: "null" }).path, ["."])
		t.assert.deepStrictEqual(normalizeGrepOptions({ pattern: "*", path: ["src", "undefined"] }).path, ["src"])
		t.assert.deepStrictEqual(normalizeGrepOptions({ pattern: "*", path: ["a", "b"] }).path, ["a", "b"])
	})

	test("restores JSON-serialized path and exclude lists", (t: test.TestContext) =>
	{
		t.assert.deepStrictEqual(normalizeGrepOptions({ pattern: "*", path: '["a","b"]' }).path, ["a", "b"])
		t.assert.deepStrictEqual(normalizeGrepOptions({ pattern: "*", exclude: '["dist","build"]' }).exclude, ["dist", "build"])
		t.assert.deepStrictEqual(normalizeGrepOptions({ pattern: "*", exclude: "dist" }).exclude, ["dist"])
	})

	test("keeps explicit limit caseSensitive and literal", (t: test.TestContext) =>
	{
		const options = normalizeGrepOptions({ pattern: "*", limit: 7, caseSensitive: false, literal: true })
		t.assert.partialDeepStrictEqual(options, { limit: 7, caseSensitive: false, literal: true })
	})
})

describe("createGrepMatcher", () =>
{
	test("compiles the look-ahead pattern rejected by ripgrep and applies its semantics", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher(LOOK_AHEAD_PATTERN, false, true)
		t.assert.strictEqual(matcher.test("// plain comment"), true)
		t.assert.strictEqual(matcher.test("    // indented comment"), true)
		t.assert.strictEqual(matcher.test("// @ts-ignore"), false)
		t.assert.strictEqual(matcher.test('///<reference types="node" />'), false)
	})

	test("compiles and applies look-behind assertions", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher("(?<=//)TODO", false, true)
		t.assert.strictEqual(matcher.test("//TODO"), true)
		t.assert.strictEqual(matcher.test("TODO"), false)
	})

	test("escapes metacharacters in literal mode", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher("a.b", true, true)
		t.assert.strictEqual(matcher.test("a.b"), true)
		t.assert.strictEqual(matcher.test("axb"), false)
	})

	test("ignores case when caseSensitive is off", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher("Foo", false, false)
		t.assert.strictEqual(matcher.test("foo"), true)
	})

	test("compiles positive lookahead assertions", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher("foo(?=bar)", false, true)
		t.assert.strictEqual(matcher.test("foobar"), true)
		t.assert.strictEqual(matcher.test("foobaz"), false)
	})

	test("compiles negative lookbehind assertions", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher("(?<!//)TODO", false, true)
		t.assert.strictEqual(matcher.test("TODO"), true)
		t.assert.strictEqual(matcher.test("//TODO"), false)
	})

	test("combines lookbehind and lookahead in one pattern", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher("(?<=//)\\w+(?= end)", false, true)
		t.assert.strictEqual(matcher.test("//task end"), true)
		t.assert.strictEqual(matcher.test("//task"), false)
	})

	test("compiles backreference patterns unsupported by ripgrep", (t: test.TestContext) =>
	{
		const matcher = createGrepMatcher("(a)\\1", false, true)
		t.assert.strictEqual(matcher.test("aa"), true)
		t.assert.strictEqual(matcher.test("ab"), false)
	})
})

describe("collectGrepMatches", () =>
{
	const targets = [{ root: __FIXTURE_ROOT, isFile: false }]

	test("finds look-ahead filtered comment lines inside included files only", async (t: test.TestContext) =>
	{
		const options = normalizeGrepOptions({ pattern: LOOK_AHEAD_PATTERN, include: "*.ts" })
		const collection = await collectGrepMatches(targets, options)
		const hits = collection.matches
			.map((match) => `${path.basename(match.path)}:${match.line}:${match.text}`)
			.sort()
		t.assert.deepStrictEqual(hits, [
			"excluded.ts:1:// should be excluded",
			"sample.ts:1:// plain comment",
			"sample.ts:5:    // indented comment",
		])
		t.assert.strictEqual(collection.truncated, false)
	})

	test("drops files matching an exclude pattern", async (t: test.TestContext) =>
	{
		const options = normalizeGrepOptions({ pattern: LOOK_AHEAD_PATTERN, include: "*.ts", exclude: "excluded.ts" })
		const collection = await collectGrepMatches(targets, options)
		const hits = collection.matches
			.map((match) => `${path.basename(match.path)}:${match.line}:${match.text}`)
			.sort()
		t.assert.deepStrictEqual(hits, [
			"sample.ts:1:// plain comment",
			"sample.ts:5:    // indented comment",
		])
	})

	test("flags truncation when matches exceed the limit", async (t: test.TestContext) =>
	{
		const options = normalizeGrepOptions({ pattern: LOOK_AHEAD_PATTERN, include: "*.ts", limit: 1 })
		const collection = await collectGrepMatches(targets, options)
		t.assert.strictEqual(collection.matches.length, 1)
		t.assert.strictEqual(collection.truncated, true)
	})
})

describe("buildGrepResult", () =>
{
	test("maps absolute paths to location-relative output and renders match lines", (t: test.TestContext) =>
	{
		const collection = {
			matches: [{ path: "/project/src/a.ts", line: 3, text: "// hi" }],
			truncated: false,
		}
		const result = buildGrepResult("/project", collection, [])
		t.assert.deepStrictEqual(result.output, [{ path: "src/a.ts", line: 3, text: "// hi" }])
		t.assert.strictEqual(result.metadata.count, 1)
		t.assert.strictEqual(result.metadata.truncated, false)
		t.assert.ok(result.content.startsWith("Found 1 matches"))
		t.assert.ok(result.content.includes("Line 3: // hi"))
	})
})

describe("使用者指定的 look-ahead 搜尋請求", () =>
{
	const REQUEST = {
		include: "*.ts",
		limit: 300,
		path: "D:\\Users\\WebstormProjects\\nodejs-yarn\\debug-color",
		pattern: LOOK_AHEAD_PATTERN,
	}

	test("searches the requested directory without look-around errors", async (t: test.TestContext) =>
	{
		if (!statSync(REQUEST.path, { throwIfNoEntry: false })?.isDirectory())
		{
			t.skip(`target directory unavailable: ${REQUEST.path}`)
			return
		}
		const options = normalizeGrepOptions(REQUEST)
		/** look-ahead 樣式在此引擎應正常執行；若失敗會以例外使本測試直接失敗 */
		const collection = await collectGrepMatches([{ root: REQUEST.path, isFile: false }], options)

		t.assert.ok(collection.matches.length > 0, `expected matches under ${REQUEST.path}, got ${collection.matches.length}`)
		t.assert.ok(collection.matches.length <= REQUEST.limit)
		const matcher = createGrepMatcher(REQUEST.pattern, options.literal, options.caseSensitive)
		for (const match of collection.matches)
		{
			/** 每筆命中都必須實際通過 look-ahead 樣式與 include 篩選 */
			t.assert.ok(matcher.test(match.text), `line ${match.line} of ${match.path}: ${match.text}`)
			t.assert.ok(match.path.endsWith(".ts"), match.path)
		}
	})
})
