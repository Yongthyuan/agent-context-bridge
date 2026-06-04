import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { aiderAdapter } from "../../src/adapters/aider.ts";
import { cursorAdapter } from "../../src/adapters/cursor.ts";
import { geminiCliAdapter } from "../../src/adapters/geminiCli.ts";
import { opencodeAdapter } from "../../src/adapters/opencode.ts";
import type { AgentAdapter } from "../../src/adapters/types.ts";
import type { CanonicalOp, ProjectIdentity } from "../../src/types.ts";

const project: ProjectIdentity = {
  cwd: "/workspace/agent-context-bridge",
  canonical_path: "/workspace/agent-context-bridge",
  workspace_hash: "abc123",
};

test("Gemini CLI adapter detects JSONL sessions and preserves unknown records", async () => {
  const events = await parseFixture(geminiCliAdapter, "gemini-session.jsonl");

  assert.deepEqual(ops(events), ["session.start", "user.message", "assistant.message", "shell.exec", "context.compact", "assistant.message"]);
  assert.equal(events[0].source_agent, "gemini_cli");
  assert.equal(events[3].metadata.tool_name, "run_shell_command");
  assert.equal(events[3].metadata.command, "npm test");
  assert.equal(events[5].raw_ref?.line_start, 6);
});

test("opencode adapter detects JSONL sessions and maps search and edit tools", async () => {
  const events = await parseFixture(opencodeAdapter, "opencode-session.jsonl");

  assert.deepEqual(ops(events), ["session.start", "user.message", "assistant.message", "file.search", "file.modify", "assistant.message"]);
  assert.equal(events[3].metadata.tool_name, "grep");
  assert.equal(events[3].metadata.file_path, "src");
  assert.equal(events[4].metadata.file_path, "src/service.ts");
  assert.equal(events[5].raw_ref?.line_start, 6);
});

test("Cursor adapter detects JSONL sessions and maps read/edit/compact events", async () => {
  const events = await parseFixture(cursorAdapter, "cursor-session.jsonl");

  assert.deepEqual(ops(events), ["session.start", "user.message", "assistant.message", "file.read", "file.modify", "context.compact"]);
  assert.equal(events[3].metadata.tool_name, "read_file");
  assert.equal(events[3].metadata.file_path, "src/ui/server.ts");
  assert.equal(events[5].raw_ref?.line_start, 6);
});

test("Aider adapter detects Markdown sessions and maps tool sections", async () => {
  const events = await parseFixture(aiderAdapter, "aider-session.md");

  assert.deepEqual(ops(events), [
    "session.start",
    "user.message",
    "assistant.message",
    "shell.exec",
    "file.modify",
    "assistant.message",
    "context.compact",
  ]);
  assert.equal(events[3].metadata.tool_name, "shell");
  assert.equal(events[3].metadata.command, "pytest");
  assert.equal(events[4].metadata.file_path, "src/export/projectMemory.ts");
  assert.equal(events[5].raw_ref?.line_start, 25);
});

test("V2 JSONL adapters preserve malformed JSONL lines as raw-ref evidence", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "gemini-malformed-root-"));
  const nativePath = path.join(root, "malformed-gemini.jsonl");
  await writeFile(
    nativePath,
    [
      "\0\0\0\0",
      JSON.stringify({ role: "user", content: "continue after malformed line" }),
      "",
    ].join("\n"),
    "utf8",
  );

  const sessions = await geminiCliAdapter.detectSessions(project, { sessionRoots: [root] });
  assert.equal(sessions.length, 1);
  const events = await geminiCliAdapter.parseSession(sessions[0]);
  assert.equal(events[0].canonical_op, "assistant.message");
  assert.match(events[0].summary, /Malformed JSONL line 1/);
  assert.equal(events[0].metadata.parse_error !== undefined, true);
  assert.equal(events[0].raw_ref?.line_start, 1);
  assert.equal(events[1].canonical_op, "user.message");
});

async function parseFixture(adapter: AgentAdapter, fixtureName: string) {
  const root = await mkdtemp(path.join(tmpdir(), `${adapter.id}-root-`));
  const nativePath = path.join(root, fixtureName);
  await mkdir(root, { recursive: true });
  await copyFile(path.join("tests", "fixtures", fixtureName), nativePath);

  const sessions = await adapter.detectSessions(project, { sessionRoots: [root] });
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].source_agent, adapter.id);
  assert.equal(sessions[0].project_match, "exact");

  const events = await adapter.parseSession(sessions[0]);
  assert.ok(events.every((event) => event.raw_ref?.path === nativePath));
  return events;
}

function ops(events: Array<{ canonical_op: CanonicalOp }>): CanonicalOp[] {
  return events.map((event) => event.canonical_op);
}
