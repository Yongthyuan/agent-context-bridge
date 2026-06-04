import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  bridge_export_project_memory,
  bridge_check_policy,
  bridge_get_collab_status,
  bridge_get_protocol_descriptor,
  bridge_get_remote_status,
  bridge_get_team_audit,
  bridge_get_handoff_packet,
  bridge_get_hook_status,
  bridge_get_raw_excerpt,
  bridge_get_sync_status,
  bridge_get_timeline,
  bridge_list_sessions,
  bridge_list_agents,
  bridge_list_registry_packs,
  bridge_negotiate_protocol,
  bridge_plan_hook_install,
  bridge_search_events,
  bridge_validate_registry_pack,
} from "../../src/mcp.ts";

test("MCP facade exposes concise session, handoff, raw, and sync responses", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-mcp-"));
  const claudeRoot = path.join(projectRoot, "native", "claude");
  const codexRoot = path.join(projectRoot, "native", "codex");
  await mkdir(claudeRoot, { recursive: true });
  await mkdir(codexRoot, { recursive: true });
  await copyFile(path.join("tests", "fixtures", "claude-session.jsonl"), path.join(claudeRoot, "claude-session.jsonl"));
  await copyFile(path.join("tests", "fixtures", "codex-session.jsonl"), path.join(codexRoot, "codex-session.jsonl"));

  const context = { projectRoot, sessionRoots: { claude_code: [claudeRoot], codex: [codexRoot] } };
  const sessions = await bridge_list_sessions(context);
  assert.equal(sessions.sessions.length, 2);

  const packet = await bridge_get_handoff_packet({ ...context, from: "claude", to: "codex", latest: true });
  assert.match(packet.continuation_prompt, /Continue this handoff in Codex/);
  assert.ok(packet.raw_evidence_refs.length > 0);

  const raw = await bridge_get_raw_excerpt({
    ...context,
    session: "claude:claude-session",
    around: "npm test",
  });
  assert.match(raw.markdown, /line 2/);

  const status = await bridge_get_sync_status(context);
  assert.equal(status.hook_coverage, "partial");

  const agents = await bridge_list_agents(context);
  assert.ok(agents.agents.some((agent) => agent.id === "gemini_cli"));

  const timeline = await bridge_get_timeline({ ...context, agent: "claude", limit: 2 });
  assert.equal(timeline.timeline.length, 2);
  assert.ok(timeline.timeline[0].raw_ref);

  const search = await bridge_search_events({ ...context, query: "npm test", agent: "claude", limit: 2 });
  assert.ok(search.results.some((result) => result.snippet.includes("npm test")));

  const packs = await bridge_list_registry_packs(context);
  assert.ok(packs.packs.some((pack) => pack.id === "gemini-cli"));

  const validation = await bridge_validate_registry_pack({ ...context, pack: "gemini-cli" });
  assert.equal(validation.valid, true);

  const hookStatus = await bridge_get_hook_status({ ...context, agent: "claude" });
  assert.equal(hookStatus.hook_coverage, "partial");

  const hookPlan = await bridge_plan_hook_install({ ...context, agent: "codex" });
  assert.equal(hookPlan.requires_confirmation, true);

  const memory = await bridge_export_project_memory({ ...context, format: "json" });
  assert.match(memory.path, /project-memory\.json$/);

  const descriptor = await bridge_get_protocol_descriptor(context);
  assert.equal(descriptor.protocol_version, "1.0");

  const negotiation = await bridge_negotiate_protocol({ ...context, from: "codex", to: "claude" });
  assert.equal(negotiation.target_agent, "claude_code");
  assert.ok(negotiation.shared_canonical_ops.includes("shell.exec"));

  const policy = await bridge_check_policy({ ...context, action: "remote.push", agent: "codex" });
  assert.equal(policy.allowed, false);

  const teamAudit = await bridge_get_team_audit(context);
  assert.equal(teamAudit.valid, true);

  const remote = await bridge_get_remote_status(context);
  assert.equal(remote.enabled, false);

  const collab = await bridge_get_collab_status(context);
  assert.equal(collab.schema_version, "1.0");
});
