import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  buildCcSwitchManifest,
  createCcSwitchSessionIndex,
} from "../../src/integrations/ccSwitch.ts";

test("cc-switch manifest describes the bridge as a local MCP context handoff integration", () => {
  const manifest = buildCcSwitchManifest({
    projectRoot: "/workspace/app",
    command: "bridge-mcp",
  });

  assert.equal(manifest.schema_version, "1.0");
  assert.equal(manifest.integration_id, "agent-context-bridge");
  assert.equal(manifest.mcp_server.name, "agent-context-bridge");
  assert.equal(manifest.mcp_server.command, "bridge-mcp");
  assert.deepEqual(manifest.cc_switch_capabilities, [
    "session.index",
    "session.handoff",
    "mcp.install_manifest",
    "local_only",
  ]);
  assert.ok(manifest.tools.some((tool) => tool.name === "bridge_cc_switch_sessions"));
  assert.ok(manifest.security.local_only);
  assert.equal(manifest.security.writes_cc_switch_db, false);
});

test("cc-switch session index maps detected sessions to provider metadata and handoff commands", async () => {
  const fixture = await createBridgeFixture();
  const index = await createCcSwitchSessionIndex(
    {
      projectRoot: fixture.projectRoot,
      sessionRoots: {
        claude_code: [fixture.claudeRoot],
        codex: [fixture.codexRoot],
      },
    },
    { target: "codex" },
  );

  assert.equal(index.schema_version, "1.0");
  assert.equal(index.sessions.length, 2);

  const claude = index.sessions.find((session) => session.providerId === "claude");
  assert.ok(claude);
  assert.equal(claude.sessionId, "claude-session");
  assert.equal(claude.bridgeSelector, "claude:claude-session");
  assert.equal(claude.projectDir, fixture.projectRoot);
  assert.equal(claude.sourcePath.endsWith("claude-session.jsonl"), true);
  assert.match(claude.summary, /Please fix the failing parser test/);
  assert.match(claude.resumeCommand ?? "", /claude --resume claude-session/);
  assert.match(claude.handoffCommand, /bridge cc-switch handoff --session claude:claude-session --target codex/);

  const codex = index.sessions.find((session) => session.providerId === "codex");
  assert.ok(codex);
  assert.equal(codex.bridgeSelector, "codex:codex-session");
  assert.match(codex.resumeCommand ?? "", /codex resume codex-session/);
});

async function createBridgeFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-cc-switch-"));
  const claudeRoot = path.join(projectRoot, "native", "claude");
  const codexRoot = path.join(projectRoot, "native", "codex");
  await mkdir(claudeRoot, { recursive: true });
  await mkdir(codexRoot, { recursive: true });
  await copyFile(path.join("tests", "fixtures", "claude-session.jsonl"), path.join(claudeRoot, "claude-session.jsonl"));
  await copyFile(path.join("tests", "fixtures", "codex-session.jsonl"), path.join(codexRoot, "codex-session.jsonl"));

  for (const file of [path.join(claudeRoot, "claude-session.jsonl"), path.join(codexRoot, "codex-session.jsonl")]) {
    const contents = await readFile(file, "utf8");
    await writeFile(file, contents.replaceAll("/workspace/agent-context-bridge", projectRoot.replaceAll("\\", "/")));
  }

  return { projectRoot, claudeRoot, codexRoot };
}
