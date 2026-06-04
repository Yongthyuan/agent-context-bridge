import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { claudeCodeAdapter } from "../../src/adapters/claudeCode.ts";
import { codexAdapter } from "../../src/adapters/codex.ts";
import { createDefaultRegistry } from "../../src/registry.ts";
import type { ProjectIdentity } from "../../src/types.ts";

const project: ProjectIdentity = {
  cwd: "/workspace/agent-context-bridge",
  canonical_path: "/workspace/agent-context-bridge",
  workspace_hash: "abc123",
};

test("Claude adapter detects JSONL sessions and parses canonical events with raw refs", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "claude-root-"));
  const sessionDir = path.join(root, "project");
  const nativePath = path.join(sessionDir, "session-1.jsonl");
  await mkdir(sessionDir, { recursive: true });
  await copyFile(path.join("tests", "fixtures", "claude-session.jsonl"), nativePath);

  const sessions = await claudeCodeAdapter.detectSessions(project, { sessionRoots: [root] });
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].source_agent, "claude_code");
  assert.equal(sessions[0].project_match, "exact");
  assert.equal(sessions[0].confidence, 0.9);

  const events = await claudeCodeAdapter.parseSession(sessions[0]);
  assert.deepEqual(
    events.map((event) => event.canonical_op),
    [
      "user.message",
      "assistant.message",
      "shell.exec",
      "file.read",
      "file.modify",
      "task.plan",
      "agent.delegate",
      "mcp.call",
      "assistant.message",
      "context.compact",
    ],
  );
  assert.equal(events[2].metadata.tool_name, "Bash");
  assert.equal(events[2].metadata.command, "npm test");
  assert.equal(events[3].metadata.file_path, "src/parser.ts");
  assert.equal(events[8].metadata.tool_name, "MysteryTool");
  assert.equal(events[8].raw_ref?.line_start, 8);
});

test("adapter ABI exposes packet rendering and hook fallback installation", async () => {
  const session = {
    source_agent: "claude_code" as const,
    id: "claude-fixture",
    title: "Parser fix",
    native_path: path.join("tests", "fixtures", "claude-session.jsonl"),
    project_match: "exact" as const,
    confidence: 0.9,
  };
  const events = await claudeCodeAdapter.parseSession(session);
  const packet = await claudeCodeAdapter.renderPacket({
    targetAgent: "codex",
    session,
    events,
    registry: createDefaultRegistry(),
  });
  const hooks = await claudeCodeAdapter.installHooks(project);

  assert.equal(packet.target_agent, "codex");
  assert.equal(hooks.installed, false);
  assert.equal(hooks.hook_coverage, "partial");
  assert.equal(hooks.fallback, "session_parser");
  assert.ok(hooks.events.includes("PreCompact"));
});

test("Codex adapter detects JSONL sessions and parses function calls", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "codex-root-"));
  const nativePath = path.join(root, "codex-fixture.jsonl");
  await copyFile(path.join("tests", "fixtures", "codex-session.jsonl"), nativePath);

  const sessions = await codexAdapter.detectSessions(project, { sessionRoots: [root] });
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].source_agent, "codex");
  assert.equal(sessions[0].project_match, "exact");

  const events = await codexAdapter.parseSession(sessions[0]);
  assert.deepEqual(
    events.map((event) => event.canonical_op),
    [
      "session.start",
      "user.message",
      "assistant.message",
      "shell.exec",
      "file.modify",
      "task.plan",
      "mcp.call",
      "context.compact",
    ],
  );
  assert.equal(events[3].metadata.tool_name, "exec_command");
  assert.equal(events[3].metadata.command, "npm test");
  assert.match(events[4].summary, /apply_patch/);
  assert.equal(events[7].raw_ref?.line_start, 8);
});

test("Claude and Codex adapters preserve malformed JSONL lines as evidence", async () => {
  const claudeRoot = await mkdtemp(path.join(tmpdir(), "claude-malformed-root-"));
  const claudeSessionDir = path.join(claudeRoot, "project");
  const claudePath = path.join(claudeSessionDir, "malformed.jsonl");
  await mkdir(claudeSessionDir, { recursive: true });
  await writeFile(
    claudePath,
    [
      "\0\0\0\0",
      JSON.stringify({ type: "user", message: { role: "user", content: "continue from malformed evidence" } }),
      "",
    ].join("\n"),
    "utf8",
  );

  const [claudeSession] = await claudeCodeAdapter.detectSessions(project, { sessionRoots: [claudeRoot] });
  const claudeEvents = await claudeCodeAdapter.parseSession(claudeSession);
  assert.equal(claudeEvents[0].canonical_op, "assistant.message");
  assert.match(claudeEvents[0].summary, /Malformed JSONL line 1/);
  assert.equal(claudeEvents[0].metadata.parse_error !== undefined, true);
  assert.equal(claudeEvents[0].raw_ref?.line_start, 1);
  assert.equal(claudeEvents[1].canonical_op, "user.message");

  const codexRoot = await mkdtemp(path.join(tmpdir(), "codex-malformed-root-"));
  const codexPath = path.join(codexRoot, "malformed.jsonl");
  await writeFile(
    codexPath,
    [
      "\0\0\0\0",
      JSON.stringify({ payload: { type: "message", role: "user", content: "continue after parse failure" } }),
      "",
    ].join("\n"),
    "utf8",
  );

  const [codexSession] = await codexAdapter.detectSessions(project, { sessionRoots: [codexRoot] });
  const codexEvents = await codexAdapter.parseSession(codexSession);
  assert.equal(codexEvents[0].canonical_op, "assistant.message");
  assert.match(codexEvents[0].summary, /Malformed JSONL line 1/);
  assert.equal(codexEvents[0].metadata.parse_error !== undefined, true);
  assert.equal(codexEvents[0].raw_ref?.line_start, 1);
  assert.equal(codexEvents[1].canonical_op, "user.message");
});
