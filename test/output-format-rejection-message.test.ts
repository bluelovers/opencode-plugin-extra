/// <reference types="node" />
import { describe, test } from "node:test"
import type { IPermissionRule } from "../lib/effective-value/effective-value.js"
import { formatRejectionMessage, MESSAGE_TEXT } from "../lib/output-format.js"
import { EnumRejectionTrigger } from '../lib/types/opencode-permission';

const DENY_RULES: readonly IPermissionRule[] = [
	{ action: "glob", resource: "*/node_modules*", effect: "deny" },
]

const TEST_FIXTURES =
	{
		deny:
			{
				trigger: EnumRejectionTrigger.DENY,
				action: "glob",
				resources: ["*/node_modules*", "."],
				rules: DENY_RULES,
				reason: "Permission denied: glob",
				effective: "deny",
			},
		ask:
			{
				trigger: EnumRejectionTrigger.ASK,
				action: "external_directory",
				resources: ["/outside/plugins"],
				rules: [] as readonly IPermissionRule[],
				feedback: "abc",
				effective: "ask",
			},
		unknown:
			{
				trigger: EnumRejectionTrigger.UNKNOWN,
				action: "glob",
				resources: ["**"],
				rules: [] as readonly IPermissionRule[],
				effective: "deny",
			},
	}

describe("formatRejectionMessage", () =>
{
	test("deny rejection names the matched rule and the reason", (t: test.TestContext) =>
	{
		const message = formatRejectionMessage(TEST_FIXTURES.deny)
		t.assert.ok(message.startsWith(MESSAGE_TEXT.rejection.headline.deny))
		t.assert.ok(message.includes(`${MESSAGE_TEXT.rejection.rules}:`))
		t.assert.ok(message.includes(`${MESSAGE_TEXT.rejection.reason}: ${TEST_FIXTURES.deny.reason}`))
		t.assert.snapshot(message)
	})

	test("ask rejection surfaces the feedback without rule details", (t: test.TestContext) =>
	{
		const message = formatRejectionMessage(TEST_FIXTURES.ask)
		t.assert.ok(message.startsWith(MESSAGE_TEXT.rejection.headline.ask))
		t.assert.ok(message.includes(`${MESSAGE_TEXT.rejection.feedback}: ${TEST_FIXTURES.ask.feedback}`))
		t.assert.ok(!message.includes(`${MESSAGE_TEXT.rejection.rules}:`))
		t.assert.snapshot(message)
	})

	test("unknown rejection falls back to the effective permission value", (t: test.TestContext) =>
	{
		const message = formatRejectionMessage(TEST_FIXTURES.unknown)
		t.assert.ok(message.startsWith(MESSAGE_TEXT.rejection.headline.unknown))
		t.assert.ok(message.includes(`${MESSAGE_TEXT.rejection.effective}: ${TEST_FIXTURES.unknown.effective}`))
		t.assert.snapshot(message)
	})
})
