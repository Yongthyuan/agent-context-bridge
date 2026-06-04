import assert from "node:assert/strict";
import { test } from "node:test";

import { buildTimeline } from "../../src/events/timeline.ts";
import type { NormalizedEvent } from "../../src/types.ts";

test("builds bounded timeline entries with filters and compact boundaries", () => {
  const timeline = buildTimeline(events, { agent: "claude_code", limit: 3 });

  assert.deepEqual(
    timeline.map((entry) => entry.canonical_op),
    ["user.message", "shell.exec", "context.compact"],
  );
  assert.equal(timeline[2].boundary, "compact");
  assert.equal(timeline[1].raw_ref?.line_start, 2);
});

test("filters timeline by session and canonical operation", () => {
  const timeline = buildTimeline(events, { sessionId: "codex-1", op: "file.modify", limit: 10 });

  assert.equal(timeline.length, 1);
  assert.equal(timeline[0].source_agent, "codex");
  assert.equal(timeline[0].summary, "apply_patch: src/service.ts");
});

const events: NormalizedEvent[] = [
  event("claude_code", "claude-1", 1, "user.message", "Please run npm test"),
  event("claude_code", "claude-1", 2, "shell.exec", "Bash: npm test", { tool_name: "Bash", command: "npm test" }),
  event("claude_code", "claude-1", 3, "context.compact", "Compacted old context"),
  event("codex", "codex-1", 4, "file.modify", "apply_patch: src/service.ts", { tool_name: "apply_patch", file_path: "src/service.ts" }),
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

