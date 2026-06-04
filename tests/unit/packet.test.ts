import assert from "node:assert/strict";
import { test } from "node:test";

import { claudeCodeAdapter } from "../../src/adapters/claudeCode.ts";
import { codexAdapter } from "../../src/adapters/codex.ts";
import type { DetectedSession } from "../../src/adapters/types.ts";
import { renderPacket } from "../../src/packet.ts";
import { createDefaultRegistry } from "../../src/registry.ts";
import type { NormalizedEvent } from "../../src/types.ts";

test("renders a Claude to Codex packet with patch and verification guidance", async () => {
  const session: DetectedSession = {
    source_agent: "claude_code",
    id: "claude-fixture",
    title: "Parser fix",
    native_path: "tests/fixtures/claude-session.jsonl",
    project_match: "exact",
    confidence: 0.9,
  };
  const events = await claudeCodeAdapter.parseSession(session);
  const packet = renderPacket({
    sourceAgent: "claude_code",
    targetAgent: "codex",
    session,
    events,
    registry: createDefaultRegistry(),
  });

  assert.equal(packet.source_agent, "claude_code");
  assert.equal(packet.target_agent, "codex");
  assert.deepEqual(packet.files_touched, ["src/parser.ts"]);
  assert.deepEqual(packet.commands, ["npm test"]);
  assert.deepEqual(packet.unresolved_tasks, ["Fix parser"]);
  assert.equal(packet.compact_loss_report.compacted, true);
  assert.equal(packet.hook_coverage, "partial");
  assert.match(packet.continuation_prompt, /apply_patch/);
  assert.match(packet.continuation_prompt, /git diff/);
  assert.match(packet.continuation_prompt, /Task.*narrative-only/s);
  assert.ok(packet.confidence_score < 0.9);
  assert.ok(packet.unmapped_tools.some((tool) => tool.source_tool === "MysteryTool"));
});

test("renders a Codex to Claude packet with edit and plan-state guidance", async () => {
  const session: DetectedSession = {
    source_agent: "codex",
    id: "codex-fixture",
    title: "Packet rendering",
    native_path: "tests/fixtures/codex-session.jsonl",
    project_match: "exact",
    confidence: 0.9,
  };
  const events = await codexAdapter.parseSession(session);
  const packet = renderPacket({
    sourceAgent: "codex",
    targetAgent: "claude_code",
    session,
    events,
    registry: createDefaultRegistry(),
  });

  assert.deepEqual(packet.commands, ["npm test"]);
  assert.match(packet.continuation_prompt, /Edit\/MultiEdit/);
  assert.match(packet.continuation_prompt, /TodoWrite/);
  assert.match(packet.continuation_prompt, /shell\/test outputs/);
  assert.ok(packet.raw_evidence_refs.length >= events.length);
});

test("renders target-specific guidance for Gemini CLI packets", async () => {
  const session: DetectedSession = {
    source_agent: "claude_code",
    id: "claude-fixture",
    title: "Parser fix",
    native_path: "tests/fixtures/claude-session.jsonl",
    project_match: "exact",
    confidence: 0.9,
  };
  const events = await claudeCodeAdapter.parseSession(session);
  const packet = renderPacket({
    sourceAgent: "claude_code",
    targetAgent: "gemini_cli",
    session,
    events,
    registry: createDefaultRegistry(),
  });

  assert.equal(packet.target_agent, "gemini_cli");
  assert.match(packet.continuation_prompt, /Continue this handoff in Gemini CLI/);
  assert.match(packet.continuation_prompt, /semantic replay/);
  assert.match(packet.continuation_prompt, /raw evidence/);
});

test("bounds long timeline and session summaries instead of embedding full transcript text", () => {
  const longText = "x".repeat(5000);
  const event: NormalizedEvent = {
    schema_version: "1.0",
    id: "event_1",
    source_agent: "codex",
    session_id: "long",
    canonical_op: "assistant.message",
    summary: longText,
    metadata: {},
  };

  const packet = renderPacket({
    sourceAgent: "codex",
    targetAgent: "claude_code",
    session: {
      source_agent: "codex",
      id: "long",
      title: longText,
      native_path: "session.jsonl",
      project_match: "exact",
      confidence: 0.9,
    },
    events: [event],
    registry: createDefaultRegistry(),
  });

  assert.ok(packet.session_summary.length < 400);
  assert.ok(packet.timeline_summary[0].length < 400);
  assert.match(packet.timeline_summary[0], /\[truncated\]/);
});
