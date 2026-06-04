import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";

import { defaultBridgeConfig } from "../../src/config.ts";

const execFileAsync = promisify(execFile);

test("CLI lists both Claude and Codex sessions with source prefixes", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["list"], fixture);

  assert.match(stdout, /\[Claude\] Please fix the failing parser test\./);
  assert.match(stdout, /\[Codex\] Implement packet rendering\./);
});

test("CLI lists built-in agents with aliases and default roots", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["agents", "list"], fixture);

  for (const expected of [
    "Claude Code (claude_code)",
    "Codex (codex)",
    "Gemini CLI (gemini_cli)",
    "opencode (opencode)",
    "Cursor (cursor)",
    "Aider (aider)",
  ]) {
    assert.match(stdout, new RegExp(expected.replace(/[()]/g, "\\$&")));
  }

  assert.match(stdout, /aliases=gemini,gemini_cli/);
  assert.match(stdout, /roots=~\/\.gemini/);
});

test("CLI exposes cc-switch manifest and session index as JSON", async () => {
  const fixture = await createCliFixture();
  const manifestResult = await runBridge(["cc-switch", "manifest"], fixture);
  const sessionsResult = await runBridge(["cc-switch", "sessions", "--target", "codex"], fixture);

  const manifest = JSON.parse(manifestResult.stdout) as {
    integration_id: string;
    mcp_server: { name: string };
    security: { writes_cc_switch_db: boolean };
  };
  const index = JSON.parse(sessionsResult.stdout) as {
    sessions: Array<{
      providerId: string;
      bridgeSelector: string;
      projectDir: string;
      handoffCommand: string;
    }>;
  };

  assert.equal(manifest.integration_id, "agent-context-bridge");
  assert.equal(manifest.mcp_server.name, "agent-context-bridge");
  assert.equal(manifest.security.writes_cc_switch_db, false);
  assert.ok(index.sessions.some((session) => session.bridgeSelector === "claude:claude-session"));
  assert.ok(index.sessions.some((session) => session.providerId === "codex"));
  assert.ok(index.sessions.every((session) => session.projectDir === fixture.projectRoot));
  assert.ok(index.sessions.every((session) => session.handoffCommand.includes("bridge cc-switch handoff")));
});

test("CLI cc-switch handoff creates a packet and returns continuation JSON", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["cc-switch", "handoff", "--session", "claude:claude-session", "--target", "codex"], fixture);
  const result = JSON.parse(stdout) as {
    packet_path: string;
    source_session: string;
    target: string;
    continuation_prompt: string;
  };

  assert.equal(result.source_session, "claude:claude-session");
  assert.equal(result.target, "codex");
  assert.match(result.continuation_prompt, /Continue this handoff in Codex/);
  assert.match(result.packet_path, /\.agent-bridge\/packets\/claude-session-to-codex\.md$/);
});

test("CLI detect initializes project-local bridge storage", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["detect"], fixture);

  assert.match(stdout, /Workspace hash:/);
  assert.ok((await stat(path.join(fixture.projectRoot, ".agent-bridge", "config.json"))).isFile());
  assert.ok((await stat(path.join(fixture.projectRoot, ".agent-bridge", "registry", "default-mappings.json"))).isFile());
});

test("CLI handoff creates a target-specific packet without injecting full raw transcript", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["handoff", "--from", "claude", "--to", "codex", "--latest"], fixture);
  const packetPath = stdout.match(/Packet written: (.+)$/m)?.[1];

  assert.ok(packetPath);
  const markdown = await readFile(packetPath, "utf8");
  assert.match(markdown, /Continue this handoff in Codex/);
  assert.match(markdown, /apply_patch/);
  assert.doesNotMatch(markdown, /old_string/);
  assert.match(markdown, /Raw evidence refs/);
});

test("CLI open prints and writes a packet for an explicit session selector", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["open", "codex:codex-session", "--target", "claude"], fixture);

  assert.match(stdout, /Continue this handoff in Claude Code/);
  assert.match(stdout, /Packet written:/);
});

test("CLI raw returns original evidence around a query", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["raw", "claude:claude-session", "--around", "npm test"], fixture);

  assert.match(stdout, /Raw Evidence: claude_code:claude-session/);
  assert.match(stdout, /line 2/);
  assert.match(stdout, /npm test/);
});

test("CLI timeline returns bounded raw-ref-linked event entries", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["timeline", "--agent", "claude", "--op", "shell.exec", "--limit", "1"], fixture);

  assert.match(stdout, /Timeline/);
  assert.match(stdout, /claude_code:claude-session/);
  assert.match(stdout, /shell\.exec/);
  assert.match(stdout, /line 2/);
  assert.doesNotMatch(stdout, /line 3/);
});

test("CLI search returns bounded raw-ref-linked matches", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["search", "npm test", "--agent", "claude", "--limit", "2"], fixture);

  assert.match(stdout, /Search results/);
  assert.match(stdout, /claude_code:claude-session/);
  assert.match(stdout, /npm test/);
  assert.match(stdout, /line 2/);
});

test("CLI registry marketplace lists validates and installs local packs", async () => {
  const fixture = await createCliFixture();
  const available = await runBridge(["registry", "list", "--available"], fixture);
  const validation = await runBridge(["registry", "validate", "--pack", "gemini-cli"], fixture);
  const install = await runBridge(["registry", "install", "gemini-cli"], fixture);

  assert.match(available.stdout, /gemini-cli/);
  assert.match(validation.stdout, /valid/);
  assert.match(install.stdout, /Installed gemini-cli/);
  assert.match(install.stdout, /\.agent-bridge\/registry\/packs\/gemini-cli\.json/);
});

test("CLI exposes protocol policy team remote and collaboration commands", async () => {
  const fixture = await createCliFixture();

  const protocol = await runBridge(["protocol", "inspect"], fixture);
  const negotiation = await runBridge(["protocol", "negotiate", "--from", "codex", "--to", "claude"], fixture);
  const registry = await runBridge(["registry", "negotiate", "--from", "codex", "--to", "claude"], fixture);
  const policy = await runBridge(["policy", "check", "remote.push", "--agent", "codex"], fixture);
  const teamAppend = await runBridge(["team", "append", "--actor", "developer", "--agent", "codex", "--summary", "Implemented coordination"], fixture);
  const teamAudit = await runBridge(["team", "audit"], fixture);
  const remote = await runBridge(["remote", "status"], fixture);
  await runBridge(["collab", "start", "--agents", "codex,claude", "--mode", "single_driver"], fixture);
  const collabTurn = await runBridge(["collab", "turn", "--owner", "claude", "--phase", "review"], fixture);
  const collabStatus = await runBridge(["collab", "status"], fixture);

  assert.match(protocol.stdout, /Protocol version: 1\.0/);
  assert.match(protocol.stdout, /remote\.encrypted_bundle/);
  assert.match(negotiation.stdout, /Negotiation: codex -> claude_code/);
  assert.match(negotiation.stdout, /Shared ops:/);
  assert.match(registry.stdout, /Registry negotiation: codex -> claude_code/);
  assert.match(registry.stdout, /protocol-core/);
  assert.match(policy.stdout, /denied/i);
  assert.match(teamAppend.stdout, /Team ledger entry:/);
  assert.match(teamAudit.stdout, /Team ledger audit: valid/);
  assert.match(remote.stdout, /Remote sync: disabled/);
  assert.match(collabTurn.stdout, /Collaboration owner: claude_code phase=review/);
  assert.match(collabStatus.stdout, /Participants: codex,claude_code/);
});

test("CLI remote push and pull require explicit policy key and confirmation", async () => {
  const fixture = await createCliFixture();
  const remoteDir = await mkdtemp(path.join(tmpdir(), "bridge-cli-remote-"));
  await mkdir(path.join(fixture.projectRoot, ".agent-bridge"), { recursive: true });
  const config = defaultBridgeConfig(fixture.projectRoot);
  config.policy.remote_sync = { enabled: true, allowed_agents: ["codex"] };
  await writeFile(path.join(fixture.projectRoot, ".agent-bridge", "config.json"), `${JSON.stringify(config, null, 2)}\n`, "utf8");

  const env = { BRIDGE_TEST_SYNC_KEY: "cli-remote-secret" };
  const push = await runBridge(["remote", "push", "--to", remoteDir, "--key-env", "BRIDGE_TEST_SYNC_KEY", "--yes"], fixture, env);
  const bundlePath = push.stdout.match(/Remote bundle pushed: (.+)$/m)?.[1];
  assert.ok(bundlePath);
  const encrypted = await readFile(bundlePath, "utf8");
  assert.equal(encrypted.includes("sync_status"), false);

  const pull = await runBridge(["remote", "pull", "--from", bundlePath, "--key-env", "BRIDGE_TEST_SYNC_KEY", "--yes"], fixture, env);
  assert.match(pull.stdout, /Remote bundle pulled:/);
  assert.match(pull.stdout, /team_audit/);
});

test("CLI hooks status and plan are explicit and non-mutating by default", async () => {
  const fixture = await createCliFixture();
  const status = await runBridge(["hooks", "status", "--agent", "claude"], fixture);
  const plan = await runBridge(["hooks", "plan", "--agent", "codex"], fixture);

  assert.match(status.stdout, /Hook coverage: partial/);
  assert.match(status.stdout, /claude_code/);
  assert.match(plan.stdout, /Hook install plan: codex/);
  assert.match(plan.stdout, /requires --yes/);
  assert.match(plan.stdout, /\.agent-bridge\/hooks\/codex\.json/);
});

test("CLI memory export writes project-local Markdown memory", async () => {
  const fixture = await createCliFixture();
  const { stdout } = await runBridge(["memory", "export", "--format", "markdown"], fixture);
  const memoryPath = stdout.match(/Memory exported: (.+)$/m)?.[1];

  assert.ok(memoryPath);
  assert.match(memoryPath, /\.agent-bridge\/exports\/project-memory\.md$/);
  const markdown = await readFile(memoryPath, "utf8");
  assert.match(markdown, /Project Memory/);
  assert.match(markdown, /Raw refs/);
  assert.doesNotMatch(markdown, /old_string/);
});

test("CLI phase and sync status report owner and conflict information", async () => {
  const fixture = await createCliFixture();

  await runBridge(["phase", "set", "implementation", "--owner", "codex"], fixture);
  await runBridge(["sync", "status"], fixture);
  const { stdout } = await runBridge(["sync", "status"], fixture);

  assert.match(stdout, /Phase owner: implementation by codex/);
  assert.match(stdout, /Hook coverage: partial/);
});

async function createCliFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-cli-"));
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

async function runBridge(
  args: string[],
  fixture: { projectRoot: string; claudeRoot: string; codexRoot: string },
  extraEnv: Record<string, string> = {},
) {
  const env = {
    ...process.env,
    BRIDGE_PROJECT_ROOT: fixture.projectRoot,
    BRIDGE_CLAUDE_ROOTS: fixture.claudeRoot,
    BRIDGE_CODEX_ROOTS: fixture.codexRoot,
    ...extraEnv,
  };
  return execFileAsync(process.execPath, [path.resolve("src/cli.ts"), ...args], {
    cwd: fixture.projectRoot,
    env,
  });
}
