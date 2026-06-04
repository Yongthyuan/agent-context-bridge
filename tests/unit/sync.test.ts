import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { appendLedgerEvent } from "../../src/ledger.ts";
import { getSyncStatus, setPhaseOwner, watchStrategyForProject } from "../../src/sync.ts";

test("sync status reports phase owner, latest ledger events, and conflicts", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-sync-"));
  await setPhaseOwner(projectRoot, "implementation", "codex");
  await appendLedgerEvent(projectRoot, {
    agent: "codex",
    phase: "implementation",
    summary: "Modified parser.",
    files: ["src/parser.ts"],
    commands: ["npm test"],
    result: "failed",
    next_actions: ["Ask Claude to review"],
  });
  await appendLedgerEvent(projectRoot, {
    agent: "claude_code",
    phase: "implementation",
    summary: "Modified parser concurrently.",
    files: ["src/parser.ts"],
    commands: [],
    result: "passed",
    next_actions: [],
  });

  const status = await getSyncStatus(projectRoot);

  assert.deepEqual(status.phase_owner, { phase: "implementation", owner: "codex" });
  assert.equal(status.latest_events.length, 3);
  assert.equal(status.conflicts.length, 1);
  assert.equal(status.conflicts[0].file, "src/parser.ts");
  assert.equal(status.hook_coverage, "partial");
});

test("uses polling watch strategy for Windows-mounted WSL project paths", () => {
  assert.equal(watchStrategyForProject("/mnt/c/Users/PC/project"), "polling");
  assert.equal(watchStrategyForProject("/workspace/agent-context-bridge"), "hooks+polling");
});
