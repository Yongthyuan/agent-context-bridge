import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { appendLedgerEvent, readLedgerEvents } from "../../src/ledger.ts";

test("appends one valid JSON object per line without overwriting existing ledger entries", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-ledger-"));

  await appendLedgerEvent(projectRoot, {
    agent: "codex",
    phase: "implementation",
    summary: "Updated parser and ran tests.",
    files: ["src/parser.ts"],
    commands: ["npm test"],
    result: "failed",
    next_actions: ["Fix parser edge case"],
    raw_ref: "codex:session:turn:42",
  });
  await appendLedgerEvent(projectRoot, {
    agent: "claude_code",
    phase: "review",
    summary: "Reviewed parser behavior.",
    files: ["src/parser.ts"],
    commands: [],
    result: "passed",
    next_actions: [],
  });

  const ledgerPath = path.join(projectRoot, ".agent-bridge", "ledger.jsonl");
  const lines = (await readFile(ledgerPath, "utf8")).trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.equal(JSON.parse(lines[0]).schema_version, "1.0");
  assert.match(JSON.parse(lines[0]).event_id, /^ledger_/);

  const events = await readLedgerEvents(projectRoot);
  assert.deepEqual(
    events.map((event) => event.summary),
    ["Updated parser and ran tests.", "Reviewed parser behavior."],
  );
});
