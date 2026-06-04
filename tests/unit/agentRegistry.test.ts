import assert from "node:assert/strict";
import { test } from "node:test";

import {
  builtInAgentDefinitions,
  cliAgentAlias,
  displayPrefix,
  resolveAgentAlias,
} from "../../src/agents/agentRegistry.ts";

test("resolves V2 agent aliases to built-in agent definitions", () => {
  assert.equal(resolveAgentAlias("claude").id, "claude_code");
  assert.equal(resolveAgentAlias("claude_code").id, "claude_code");
  assert.equal(resolveAgentAlias("codex").id, "codex");
  assert.equal(resolveAgentAlias("gemini").id, "gemini_cli");
  assert.equal(resolveAgentAlias("gemini_cli").id, "gemini_cli");
  assert.equal(resolveAgentAlias("opencode").id, "opencode");
  assert.equal(resolveAgentAlias("cursor").id, "cursor");
  assert.equal(resolveAgentAlias("aider").id, "aider");
  assert.throws(() => resolveAgentAlias("unknown-agent"), /Unknown agent/);
});

test("lists all built-in V2 agents with display metadata and default roots", () => {
  const agents = builtInAgentDefinitions();
  assert.deepEqual(
    agents.map((agent) => agent.id),
    ["claude_code", "codex", "gemini_cli", "opencode", "cursor", "aider"],
  );

  const gemini = resolveAgentAlias("gemini");
  assert.equal(gemini.displayName, "Gemini CLI");
  assert.ok(gemini.aliases.includes("gemini"));
  assert.ok(gemini.defaultSessionRoots.includes("~/.gemini"));

  assert.equal(cliAgentAlias("claude_code"), "claude");
  assert.equal(cliAgentAlias("gemini_cli"), "gemini");
  assert.equal(displayPrefix("aider"), "[Aider]");
});

