import assert from "node:assert/strict";
import { test } from "node:test";

import { buildProtocolDescriptor } from "../../src/protocol/schema.ts";
import { negotiateAgents } from "../../src/protocol/negotiation.ts";
import { createDefaultRegistry } from "../../src/registry.ts";

test("protocol descriptor exposes V3 compatibility surfaces", () => {
  const descriptor = buildProtocolDescriptor();

  assert.equal(descriptor.protocol_version, "3.0");
  assert.equal(descriptor.bridge.schema_version, "3.0");
  assert.ok(descriptor.capabilities.includes("registry.version_negotiation"));
  assert.ok(descriptor.capabilities.includes("remote.encrypted_bundle"));
  assert.ok(descriptor.capabilities.includes("team.hash_chained_ledger"));
  assert.ok(descriptor.agents.some((agent) => agent.id === "codex"));
  assert.ok(descriptor.canonical_event_schema.operations.includes("shell.exec"));
});

test("agent negotiation reports shared canonical operations and registry gaps", () => {
  const report = negotiateAgents({
    sourceAgent: "codex",
    targetAgent: "claude_code",
    registry: createDefaultRegistry(),
  });

  assert.equal(report.protocol_version, "3.0");
  assert.equal(report.source_agent, "codex");
  assert.equal(report.target_agent, "claude_code");
  assert.ok(report.shared_canonical_ops.includes("shell.exec"));
  assert.ok(report.registry_mappings.some((mapping) => mapping.source_tool === "exec_command"));
  assert.ok(report.gaps.some((gap) => gap.source_tool === "mcp.call"));
  assert.ok(report.confidence > 0);
});
