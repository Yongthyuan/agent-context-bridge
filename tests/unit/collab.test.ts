import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { getCollabStatus, recordCollabTurn, startCollabSession } from "../../src/collab/session.ts";

test("collaboration session starts with participants owner and phase", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-collab-"));
  const session = await startCollabSession(projectRoot, {
    participants: ["codex", "claude_code"],
    mode: "single_driver",
    owner: "codex",
    phase: "implementation",
  });

  assert.equal(session.schema_version, "3.0");
  assert.deepEqual(session.participants, ["codex", "claude_code"]);
  assert.equal(session.owner, "codex");
  assert.equal(session.phase, "implementation");
});

test("collaboration turn updates owner phase and records non-owner warnings", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-collab-turn-"));
  await startCollabSession(projectRoot, {
    participants: ["codex", "claude_code"],
    mode: "single_driver",
    owner: "codex",
    phase: "implementation",
  });

  await recordCollabTurn(projectRoot, {
    actor: "claude_code",
    owner: "claude_code",
    phase: "review",
    summary: "Review handoff",
  });
  const status = await getCollabStatus(projectRoot);

  assert.equal(status.owner, "claude_code");
  assert.equal(status.phase, "review");
  assert.equal(status.turns.length, 1);
  assert.match(status.warnings[0], /non-owner/i);
});
