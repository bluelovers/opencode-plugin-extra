/// <reference types="node" />
import { describe, test } from "node:test"
import path from "upath2"
import { __ROOT, __TEST_FIXTURES } from "./__root.js"
import { normalizeSearchOptions } from "../lib/tool/myglob/search.js"
import type { IMyGlobInput } from "../lib/tool/myglob/schema.js"
import { search } from "../lib/tool/myglob.js"
import { collectGrepMatches, normalizeGrepOptions } from "../lib/tool/mygrep/search.js"

const __FIXTURE_ROOT = path.join(__TEST_FIXTURES, "exclude")

const EXPECTED_FIXTURE_FILES = [
	"dist/bundle.js",
	"dist/nested/deep.js",
	"src/app.ts",
	"src/types.d.ts",
	"vendor/dist/style.css",
]

const FILES_WITHOUT_TOP_DIST = ["src/app.ts", "src/types.d.ts", "vendor/dist/style.css"]

const FILES_WITHOUT_ANY_DIST = ["src/app.ts", "src/types.d.ts"]

const FILES_WITHOUT_DECLARATIONS = [
	"dist/bundle.js",
	"dist/nested/deep.js",
	"src/app.ts",
	"vendor/dist/style.css",
]

const GLOB_EXCLUDE_EXPECTED: Record<string, string[]> = {
	dist: FILES_WITHOUT_TOP_DIST,
	"dist/**": FILES_WITHOUT_TOP_DIST,
	"**/dist/**": FILES_WITHOUT_ANY_DIST,
	"*.d.ts": EXPECTED_FIXTURE_FILES,
	"**/*.d.ts": FILES_WITHOUT_DECLARATIONS,
}

const GREP_EXCLUDE_EXPECTED: Record<string, string[]> = {
	dist: FILES_WITHOUT_TOP_DIST,
	"dist/**": FILES_WITHOUT_TOP_DIST,
	"**/dist/**": FILES_WITHOUT_ANY_DIST,
	"*.d.ts": FILES_WITHOUT_DECLARATIONS,
	"**/*.d.ts": FILES_WITHOUT_DECLARATIONS,
}

const globFilesUnder = async (root: string, input: IMyGlobInput): Promise<string[]> =>
{
	const options = normalizeSearchOptions(input)
	const found: string[] = []
	for await (const entry of search(root, options))
	{
		found.push(path.relative(root, entry.path))
	}
	return found.sort()
}

const globFiles = (input: IMyGlobInput): Promise<string[]> => globFilesUnder(__FIXTURE_ROOT, input)

const grepFiles = async (exclude?: string | string[]): Promise<string[]> =>
{
	const options = normalizeGrepOptions({ pattern: "exclude-probe", exclude })
	const collection = await collectGrepMatches([{ root: __FIXTURE_ROOT, isFile: false }], options)
	const found = collection.matches.map((match) => path.relative(__FIXTURE_ROOT, match.path))
	return [...new Set(found)].sort()
}

describe("myglob search exclude", () =>
{
	test("returns every fixture file without exclude", async (t: test.TestContext) =>
	{
		const found = await globFiles({ pattern: "**/*" })
		t.assert.deepStrictEqual(found, EXPECTED_FIXTURE_FILES)
	})

	for (const [exclude, expected] of Object.entries(GLOB_EXCLUDE_EXPECTED))
	{
		test(`exclude "${exclude}"`, async (t: test.TestContext) =>
		{
			const found = await globFiles({ pattern: "**/*", exclude })
			t.assert.deepStrictEqual(found, expected)
			t.assert.snapshot(found)
		})
	}
})

describe("mygrep collectGrepMatches exclude", () =>
{
	test("matches every fixture file without exclude", async (t: test.TestContext) =>
	{
		const found = await grepFiles()
		t.assert.deepStrictEqual(found, EXPECTED_FIXTURE_FILES)
	})

	for (const [exclude, expected] of Object.entries(GREP_EXCLUDE_EXPECTED))
	{
		test(`exclude "${exclude}"`, async (t: test.TestContext) =>
		{
			const found = await grepFiles(exclude)
			t.assert.deepStrictEqual(found, expected)
			t.assert.snapshot(found)
		})
	}
})

describe("myglob exclude on the project directory", () =>
{
	test("test/**/*.ts without exclude", async (t: test.TestContext) =>
	{
		const found = await globFilesUnder(__ROOT, { pattern: "test/**/*.ts" })
		t.assert.ok(found.length > 0)
		t.assert.ok(found.every((item) => item.startsWith("test/")), found.join(", "))
		t.assert.ok(found.some((item) => item.endsWith(".d.ts")), found.join(", "))
		t.assert.snapshot(found)
	})

	test('test/**/*.ts exclude "*.d.ts"', async (t: test.TestContext) =>
	{
		const all = await globFilesUnder(__ROOT, { pattern: "test/**/*.ts" })
		const found = await globFilesUnder(__ROOT, { pattern: "test/**/*.ts", exclude: "*.d.ts" })
		t.assert.deepStrictEqual(found, all)
		t.assert.snapshot(found)
	})

	test('test/**/*.ts exclude "**/*.d.ts"', async (t: test.TestContext) =>
	{
		const all = await globFilesUnder(__ROOT, { pattern: "test/**/*.ts" })
		const found = await globFilesUnder(__ROOT, { pattern: "test/**/*.ts", exclude: "**/*.d.ts" })
		t.assert.deepStrictEqual(found, all.filter((item) => !item.endsWith(".d.ts")))
		t.assert.snapshot(found)
	})
})
