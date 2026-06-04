import assert from "node:assert/strict";
import { test } from "node:test";

import { getRawExcerpt } from "../../src/raw.ts";

test("returns bounded markdown around a query with line refs", async () => {
  const markdown = await getRawExcerpt({
    agent: "claude_code",
    sessionId: "claude-fixture",
    nativePath: "tests/fixtures/claude-session.jsonl",
    around: "npm test",
    maxChars: 500,
  });

  assert.match(markdown, /Raw Evidence: claude_code:claude-fixture/);
  assert.match(markdown, /line 2/);
  assert.match(markdown, /Bash/);
  assert.ok(markdown.length <= 500);
});

test("filters raw evidence by tool and annotates canonical mapping", async () => {
  const markdown = await getRawExcerpt({
    agent: "claude_code",
    sessionId: "claude-fixture",
    nativePath: "tests/fixtures/claude-session.jsonl",
    tool: "Edit",
    maxChars: 1000,
  });

  assert.match(markdown, /line 4/);
  assert.match(markdown, /canonical: file.modify/);
  assert.doesNotMatch(markdown, /MysteryTool/);
});

test("returns evidence since the latest compact boundary", async () => {
  const markdown = await getRawExcerpt({
    agent: "claude_code",
    sessionId: "claude-fixture",
    nativePath: "tests/fixtures/claude-session.jsonl",
    sinceCompact: true,
    maxChars: 1000,
  });

  assert.match(markdown, /line 9/);
  assert.match(markdown, /Compacting conversation/);
  assert.doesNotMatch(markdown, /line 1/);
});
