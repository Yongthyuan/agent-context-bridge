import assert from "node:assert/strict";
import { test } from "node:test";

import { createDefaultRegistry } from "../../src/registry.ts";

test("maps V1 Claude and Codex capabilities with equivalence and replayability", () => {
  const registry = createDefaultRegistry();

  assert.deepEqual(registry.findMapping("claude_code", "Bash", "codex"), {
    source_agent: "claude_code",
    source_tool: "Bash",
    canonical_op: "shell.exec",
    target_agent: "codex",
    target_equivalent: "shell/exec",
    equivalence: "exact",
    replayable: "full",
    risk: "low",
    explanation: "Claude Bash maps directly to Codex shell execution.",
  });

  const task = registry.findMapping("claude_code", "Task", "codex");
  assert.equal(task?.canonical_op, "agent.delegate");
  assert.equal(task?.equivalence, "narrative");
  assert.equal(task?.replayable, "no");

  const patch = registry.findMapping("codex", "apply_patch", "claude_code");
  assert.equal(patch?.canonical_op, "file.modify");
  assert.equal(patch?.target_equivalent, "Edit/MultiEdit");
});

test("reports unknown tools as unmapped without dropping evidence", () => {
  const registry = createDefaultRegistry();
  const report = registry.reportForTools("claude_code", "codex", ["Bash", "UnusualMcpTool"]);

  assert.equal(report.mapped.length, 1);
  assert.deepEqual(report.unmapped, [
    {
      source_agent: "claude_code",
      source_tool: "UnusualMcpTool",
      target_agent: "codex",
      canonical_op: "assistant.message",
      equivalence: "unknown",
      replayable: "no",
      risk: "medium",
      explanation: "No registry mapping exists; preserve as narrative evidence with raw refs.",
    },
  ]);
});
