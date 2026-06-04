import assert from "node:assert/strict";
import { test } from "node:test";

import { renderContinuationPrompt } from "../../src/renderers/rendererRegistry.ts";
import type { CapabilityMapping, NormalizedEvent, TargetAgentId } from "../../src/types.ts";

test("renders distinct continuation prompts for every V2 target agent", () => {
  const prompts = new Map<TargetAgentId, string>();

  for (const target of ["codex", "claude_code", "gemini_cli", "opencode", "cursor", "aider", "markdown"] as TargetAgentId[]) {
    prompts.set(target, renderContinuationPrompt({ targetAgent: target, events, unmappedTools }));
  }

  assert.match(prompts.get("codex") ?? "", /Continue this handoff in Codex/);
  assert.match(prompts.get("claude_code") ?? "", /Continue this handoff in Claude Code/);
  assert.match(prompts.get("gemini_cli") ?? "", /Continue this handoff in Gemini CLI/);
  assert.match(prompts.get("opencode") ?? "", /Continue this handoff in opencode/);
  assert.match(prompts.get("cursor") ?? "", /Continue this handoff in Cursor/);
  assert.match(prompts.get("aider") ?? "", /Continue this handoff in Aider/);
  assert.match(prompts.get("markdown") ?? "", /Render this handoff as Markdown evidence/);
  assert.equal(new Set(prompts.values()).size, prompts.size);
});

test("unknown target renderers fall back to Markdown narrative guidance", () => {
  const prompt = renderContinuationPrompt({
    targetAgent: "missing-agent" as TargetAgentId,
    events,
    unmappedTools,
  });

  assert.match(prompt, /Markdown evidence/);
  assert.match(prompt, /raw refs/);
});

const events: NormalizedEvent[] = [
  {
    schema_version: "1.0",
    id: "event_shell",
    source_agent: "claude_code",
    session_id: "claude-1",
    canonical_op: "shell.exec",
    summary: "Bash: npm test",
    metadata: { tool_name: "Bash", command: "npm test" },
  },
  {
    schema_version: "1.0",
    id: "event_file",
    source_agent: "claude_code",
    session_id: "claude-1",
    canonical_op: "file.modify",
    summary: "Edit: src/service.ts",
    metadata: { tool_name: "Edit", file_path: "src/service.ts" },
  },
];

const unmappedTools: CapabilityMapping[] = [
  {
    source_agent: "claude_code",
    source_tool: "MysteryTool",
    canonical_op: "assistant.message",
    target_agent: "codex",
    equivalence: "unknown",
    replayable: "no",
    risk: "medium",
    explanation: "Preserve as evidence.",
  },
];

