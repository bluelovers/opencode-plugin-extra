/// <reference types="node" />
import { describe, test } from "node:test"
import {
	EnumIgnoreReason,
	assertSearchable,
	assertSearchablePatterns,
	buildSearchResult,
	collectSearchEntries,
	ignoreReasonOf,
	normalizeSearchOptions,
	patternIgnoreVerdict,
	resolveSearchPatterns,
} from "../lib/tool/myglob/search.js"
import { EnumOutputFormat } from "../lib/output-format.js"
import { DEFAULT_SEARCH_LIMIT } from "../lib/types/opencode-const.js"

describe("normalizeSearchOptions", () =>
{
	test("applies built-in defaults for unspecified fields", (t: test.TestContext) =>
	{
		const options = normalizeSearchOptions({ pattern: "**/*.ts" })
		t.assert.partialDeepStrictEqual(options, {
			path: ".",
			limit: DEFAULT_SEARCH_LIMIT,
			format: EnumOutputFormat.REPORT,
		})
		t.assert.snapshot(options)
	})

	test("treats literal undefined and null paths as unspecified", (t: test.TestContext) =>
	{
		t.assert.strictEqual(normalizeSearchOptions({ pattern: "*", path: "undefined" }).path, ".")
		t.assert.strictEqual(normalizeSearchOptions({ pattern: "*", path: "null" }).path, ".")
		t.assert.strictEqual(normalizeSearchOptions({ pattern: "*", path: "src" }).path, "src")
	})

	test("restores JSON-serialized pattern lists and keeps plain strings", (t: test.TestContext) =>
	{
		t.assert.deepStrictEqual(normalizeSearchOptions({ pattern: '["a","b"]' }).pattern, ["a", "b"])
		t.assert.deepStrictEqual(normalizeSearchOptions({ pattern: '"src"' }).pattern, ["src"])
		t.assert.deepStrictEqual(normalizeSearchOptions({ pattern: "src/**" }).pattern, ["src/**"])
		t.assert.deepStrictEqual(normalizeSearchOptions({ pattern: "[1,2]" }).pattern, ["[1,2]"])
	})

	test("filters non-string exclude entries", (t: test.TestContext) =>
	{
		const options = normalizeSearchOptions({
			pattern: "*",
			exclude: ["dist", 42] as unknown as string[],
		})
		t.assert.deepStrictEqual(options.exclude, ["dist"])
	})

	test("keeps explicit limit and format", (t: test.TestContext) =>
	{
		const options = normalizeSearchOptions({ pattern: "*", limit: 5, format: EnumOutputFormat.LIST })
		t.assert.partialDeepStrictEqual(options, { limit: 5, format: EnumOutputFormat.LIST })
	})
})

describe("ignoreReasonOf", () =>
{
	const location = "/project"
	const root = "/project"

	test("flags .git segments as VCS regardless of hidden", (t: test.TestContext) =>
	{
		t.assert.strictEqual(ignoreReasonOf(location, root, "/project/.git", false, []), EnumIgnoreReason.VCS)
		t.assert.strictEqual(ignoreReasonOf(location, root, "/project/a/.git/b", true, []), EnumIgnoreReason.VCS)
	})

	test("flags dot directories only when hidden is off", (t: test.TestContext) =>
	{
		t.assert.strictEqual(ignoreReasonOf(location, root, "/project/.cache", false, []), EnumIgnoreReason.HIDDEN)
		t.assert.strictEqual(ignoreReasonOf(location, root, "/project/.cache", true, []), undefined)
	})

	test("flags targets matching an exclude pattern including contents-only styles", (t: test.TestContext) =>
	{
		t.assert.strictEqual(ignoreReasonOf(location, root, "/project/dist", false, ["dist"]), EnumIgnoreReason.EXCLUDE)
		t.assert.strictEqual(ignoreReasonOf(location, root, "/project/dist/sub", false, ["dist/**"]), EnumIgnoreReason.EXCLUDE)
		t.assert.strictEqual(ignoreReasonOf(location, root, "/project/src", false, ["dist"]), undefined)
	})
})

describe("assertSearchable", () =>
{
	test("throws with the reason detail for ignored targets", (t: test.TestContext) =>
	{
		t.assert.throws(
			() => assertSearchable("/project", "/project", "/project/.git", ".git", false, []),
			/Search path is ignored: \.git \(the \.git directory is always excluded\)/,
		)
	})
})

describe("patternIgnoreVerdict", () =>
{
	test("resolves an excluded base directory from the pattern parent", (t: test.TestContext) =>
	{
		const verdict = patternIgnoreVerdict("/project", "/project", ".", "dist/**", false, ["dist"])
		t.assert.strictEqual(verdict?.reason, EnumIgnoreReason.EXCLUDE)
		t.assert.strictEqual(verdict?.label, "dist")
	})

	test("resolves compound pattern parents for extglob and braces", (t: test.TestContext) =>
	{
		t.assert.strictEqual(patternIgnoreVerdict("/project", "/project", ".", "path/!(x)/**", false, ["path"])?.label, "path")
		t.assert.strictEqual(patternIgnoreVerdict("/project", "/project", ".", "path/{a,b}/*.ts", false, ["path"])?.label, "path")
	})

	test("flags a hidden entry named directly by a magic-less pattern", (t: test.TestContext) =>
	{
		const verdict = patternIgnoreVerdict("/project", "/project", ".", "foo/.bar", false, [])
		t.assert.strictEqual(verdict?.reason, EnumIgnoreReason.HIDDEN)
		t.assert.strictEqual(verdict?.label, "foo/.bar")
	})

	test("flags hidden directories inside magic path segments", (t: test.TestContext) =>
	{
		t.assert.strictEqual(patternIgnoreVerdict("/project", "/project", ".", "**/.cache/**", false, [])?.reason, EnumIgnoreReason.HIDDEN)
	})

	test("flags a magic-less pattern pointing at an excluded entry", (t: test.TestContext) =>
	{
		const verdict = patternIgnoreVerdict("/project", "/project", ".", "src/deep/file.ts", false, ["src/deep/file.ts"])
		t.assert.strictEqual(verdict?.reason, EnumIgnoreReason.EXCLUDE)
	})

	test("reports no verdict for a clean pattern", (t: test.TestContext) =>
	{
		t.assert.strictEqual(patternIgnoreVerdict("/project", "/project", ".", "**/*.ts", false, []), undefined)
	})
})

describe("resolveSearchPatterns", () =>
{
	test("keeps searchable patterns and collects ignored ones when both are present", (t: test.TestContext) =>
	{
		const { searchable, ignored } = resolveSearchPatterns(
			"/project",
			"/project",
			".",
			["**/*.ts", ".git/**", "foo/.bar"],
			false,
			[],
		)
		t.assert.deepStrictEqual(searchable, ["**/*.ts"])
		t.assert.deepStrictEqual(ignored.map((verdict) => verdict.pattern), [".git/**", "foo/.bar"])
		t.assert.snapshot({ searchable, ignored })
	})

	test("throws when every pattern falls in an ignored region", (t: test.TestContext) =>
	{
		t.assert.throws(
			() => resolveSearchPatterns("/project", "/project", ".", ["dist/**", ".git/**"], false, ["dist"]),
			/Search path is ignored: dist/,
		)
	})

	test("returns all patterns as searchable when nothing is ignored", (t: test.TestContext) =>
	{
		const { searchable, ignored } = resolveSearchPatterns("/project", "/project", ".", ["**/*.ts", "src/**"], false, [])
		t.assert.deepStrictEqual(searchable, ["**/*.ts", "src/**"])
		t.assert.deepStrictEqual(ignored, [])
	})
})

describe("assertSearchablePatterns", () =>
{
	test("rejects an empty pattern list", (t: test.TestContext) =>
	{
		t.assert.throws(() => assertSearchablePatterns([]), /Invalid pattern: expected a non-empty string/)
	})

	test("rejects absolute patterns combined with other values", (t: test.TestContext) =>
	{
		t.assert.throws(
			() => assertSearchablePatterns(["/abs/**", "src/**"]),
			/an absolute pattern must be a single string/,
		)
		t.assert.doesNotThrow(() => assertSearchablePatterns(["/abs/**"]))
		t.assert.doesNotThrow(() => assertSearchablePatterns(["src/**", "lib/**"]))
	})
})

describe("collectSearchEntries", () =>
{
	const stream = (paths: readonly string[]) =>
	{
		async function* generate()
		{
			for (const item of paths) yield { path: item }
		}
		return generate()
	}

	test("sorts matches and reports no truncation below the limit", async (t: test.TestContext) =>
	{
		const collection = await collectSearchEntries(stream(["b.ts", "a.ts"]), 5)
		t.assert.deepStrictEqual(collection.found, ["a.ts", "b.ts"])
		t.assert.strictEqual(collection.truncated, false)
		t.assert.snapshot(collection)
	})

	test("stops consuming the stream at the limit and flags truncation", async (t: test.TestContext) =>
	{
		let consumed = 0
		async function* counting()
		{
			for (const item of ["a", "b", "c", "d"])
			{
				consumed++
				yield { path: item }
			}
		}
		const collection = await collectSearchEntries(counting(), 2)
		t.assert.strictEqual(collection.truncated, true)
		t.assert.deepStrictEqual(collection.found, ["a", "b"])
		/** 截斷判定在取用之後：上限 2 時會先取用第 3 項才停止推進 */
		t.assert.strictEqual(consumed, 3)
		t.assert.snapshot(collection)
	})
})

describe("buildSearchResult", () =>
{
	test("maps absolute paths to location-relative posix paths with a report", (t: test.TestContext) =>
	{
		const collection = { found: ["/project/src/a.ts", "/project/src/b.ts"], truncated: false }
		const result = buildSearchResult("/project", "/project/src", collection, EnumOutputFormat.REPORT, [])
		t.assert.deepStrictEqual(result.output, [{ path: "src/a.ts" }, { path: "src/b.ts" }])
		t.assert.strictEqual(result.metadata.count, 2)
		t.assert.strictEqual(result.metadata.truncated, false)
		t.assert.snapshot(result.content)
	})

	test("marks truncation in metadata for a list", (t: test.TestContext) =>
	{
		const collection = { found: ["/project/src/a.ts"], truncated: true }
		const result = buildSearchResult("/project", "/project/src", collection, EnumOutputFormat.LIST, [])
		t.assert.strictEqual(result.metadata.truncated, true)
		t.assert.ok(result.content.includes("a.ts"))
		t.assert.snapshot(result.content)
	})

	test("appends an invalid-patterns notice when some patterns were ignored", (t: test.TestContext) =>
	{
		const collection = { found: ["/project/src/a.ts"], truncated: false }
		const ignored = [{ pattern: "dist/**", reason: EnumIgnoreReason.EXCLUDE, label: "dist" }]
		const result = buildSearchResult("/project", "/project/src", collection, EnumOutputFormat.REPORT, ignored)
		t.assert.ok(result.content.includes("[Ignored patterns (invalid): dist/** (the directory matches an exclude pattern)]"))
		t.assert.strictEqual(result.metadata.ignored.length, 1)
		t.assert.snapshot(result.content)
	})
})
