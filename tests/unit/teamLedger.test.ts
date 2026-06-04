import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { appendTeamLedgerEntry, auditTeamLedger } from "../../src/team/ledger.ts";

test("team ledger appends hash chained JSONL entries and audits valid chains", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-team-ledger-"));

  const first = await appendTeamLedgerEntry(projectRoot, {
    actor: "developer",
    agent: "codex",
    summary: "Started coordination",
    files: ["src/protocol/schema.ts"],
  });
  const second = await appendTeamLedgerEntry(projectRoot, {
    actor: "reviewer",
    agent: "claude_code",
    summary: "Reviewed coordination",
    files: [],
  });
  const audit = await auditTeamLedger(projectRoot);

  assert.equal(first.previous_hash, "genesis");
  assert.equal(second.previous_hash, first.entry_hash);
  assert.equal(audit.valid, true);
  assert.equal(audit.entries, 2);
});

test("team ledger audit detects tampering", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-team-ledger-tamper-"));
  await appendTeamLedgerEntry(projectRoot, {
    actor: "developer",
    agent: "codex",
    summary: "Original summary",
    files: [],
  });

  const file = path.join(projectRoot, ".agent-bridge", "team-ledger.jsonl");
  const tampered = (await readFile(file, "utf8")).replace("Original summary", "Tampered summary");
  await writeFile(file, tampered, "utf8");
  const audit = await auditTeamLedger(projectRoot);

  assert.equal(audit.valid, false);
  assert.equal(audit.first_bad_line, 1);
  assert.match(audit.reason ?? "", /hash/i);
});
