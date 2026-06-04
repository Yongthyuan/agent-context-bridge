import assert from "node:assert/strict";
import { test } from "node:test";

import { searchEvents } from "../../src/events/search.ts";
import type { NormalizedEvent } from "../../src/types.ts";

test("searches event summaries and metadata with bounded snippets and raw refs", () => {
  const results = searchEvents(events, { query: "npm test", limit: 5 });

  assert.equal(results.length, 2);
  assert.equal(results[0].canonical_op, "shell.exec");
  assert.match(results[0].snippet, /npm test/);
  assert.equal(results[0].raw_ref?.line_start, 2);
});

test("search filters by agent canonical op and tool name", () => {
  const results = searchEvents(events, {
    query: "service",
    agent: "codex",
    op: "file.modify",
    tool: "apply_patch",
    limit: 5,
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].source_agent, "codex");
  assert.equal(results[0].session_id, "codex-1");
});

const events: NormalizedEvent[] = [
  event("claude_code", "claude-1", 1, "user.message", "Please run npm test"),
  event("claude_code", "claude-1", 2, "shell.exec", "Bash: npm test", { tool_name: "Bash", command: "npm test" }),
  event("codex", "codex-1", 3, "file.modify", "apply_patch: src/service.ts", { tool_name: "apply_patch", file_path: "src/service.ts" }),
];

function event(
  sourceAgent: NormalizedEvent["source_agent"],
  sessionId: string,
  line: number,
  op: NormalizedEvent["canonical_op"],
  summary: string,
  metadata: Record<string, unknown> = {},
): NormalizedEvent {
  return {
    schema_version: "1.0",
    id: `${sourceAgent}_${line}`,
    source_agent: sourceAgent,
    session_id: sessionId,
    canonical_op: op,
    summary,
    raw_ref: {
      agent: sourceAgent,
      session_id: sessionId,
      path: `/tmp/${sessionId}.jsonl`,
      line_start: line,
      line_end: line,
    },
    metadata,
  };
}

