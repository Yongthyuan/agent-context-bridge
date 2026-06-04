import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { exportProjectMemory } from "../../src/export/projectMemory.ts";
import { appendLedgerEvent } from "../../src/ledger.ts";

test("exports Markdown project memory with summaries raw refs and no full transcript injection", async () => {
  const context = await createMemoryFixture();
  await appendLedgerEvent(context.projectRoot, {
    agent: "codex",
    phase: "implementation",
    summary: "Updated parser and ran tests.",
    files: ["src/parser.ts"],
    commands: ["npm test"],
    result: "passed",
    next_actions: ["Review packet output"],
  });

  const result = await exportProjectMemory(context, { format: "markdown" });
  const markdown = await readFile(result.path, "utf8");

  assert.match(markdown, /# Agent Context Bridge Project Memory/);
  assert.match(markdown, /Workspace hash:/);
  assert.match(markdown, /claude-session/);
  assert.match(markdown, /src\/parser\.ts/);
  assert.match(markdown, /npm test/);
  assert.match(markdown, /Fix parser/);
  assert.match(markdown, /Compact\/Loss Boundaries/);
  assert.match(markdown, /Raw refs/);
  assert.match(markdown, /Updated parser and ran tests/);
  assert.doesNotMatch(markdown, /old_string/);
});

test("exports JSON project memory with sessions timeline ledger and raw refs", async () => {
  const context = await createMemoryFixture();
  const result = await exportProjectMemory(context, { format: "json" });
  const json = JSON.parse(await readFile(result.path, "utf8"));

  assert.equal(json.schema_version, "1.0");
  assert.ok(json.project.workspace_hash);
  assert.ok(json.sessions.some((session: { id: string }) => session.id === "claude-session"));
  assert.ok(json.timeline.some((entry: { canonical_op: string }) => entry.canonical_op === "shell.exec"));
  assert.ok(json.files_touched.includes("src/parser.ts"));
  assert.ok(json.commands.includes("npm test"));
  assert.ok(json.unresolved_tasks.includes("Fix parser"));
  assert.ok(json.raw_refs.length > 0);
});

async function createMemoryFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-memory-"));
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
  return {
    projectRoot,
    sessionRoots: {
      claude_code: [claudeRoot],
      codex: [codexRoot],
    },
  };
}

