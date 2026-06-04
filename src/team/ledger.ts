import { appendFile, mkdir, readFile } from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";

import type { AgentId } from "../types.ts";

export interface TeamLedgerEntryInput {
  actor: string;
  agent: AgentId;
  summary: string;
  files: string[];
}

export interface TeamLedgerEntry extends TeamLedgerEntryInput {
  schema_version: "3.0";
  entry_id: string;
  timestamp: string;
  previous_hash: string;
  entry_hash: string;
}

export interface TeamLedgerAudit {
  valid: boolean;
  entries: number;
  latest_hash?: string;
  first_bad_line?: number;
  reason?: string;
}

export async function appendTeamLedgerEntry(projectRoot: string, input: TeamLedgerEntryInput): Promise<TeamLedgerEntry> {
  const previousHash = await latestEntryHash(projectRoot);
  const unsigned = {
    schema_version: "3.0" as const,
    entry_id: `team_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 10)}`,
    timestamp: new Date().toISOString(),
    previous_hash: previousHash,
    actor: input.actor,
    agent: input.agent,
    summary: input.summary,
    files: [...input.files],
  };
  const entry: TeamLedgerEntry = {
    ...unsigned,
    entry_hash: hashEntry(unsigned),
  };

  const file = teamLedgerPath(projectRoot);
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(entry)}\n`, "utf8");
  return entry;
}

export async function auditTeamLedger(projectRoot: string): Promise<TeamLedgerAudit> {
  const entries = await readTeamLedger(projectRoot);
  let previousHash = "genesis";

  for (const [index, entry] of entries.entries()) {
    if (entry.previous_hash !== previousHash) {
      return {
        valid: false,
        entries: entries.length,
        first_bad_line: index + 1,
        reason: `previous_hash mismatch: expected ${previousHash}, got ${entry.previous_hash}`,
      };
    }

    const { entry_hash: _entryHash, ...unsigned } = entry;
    const computed = hashEntry(unsigned);
    if (computed !== entry.entry_hash) {
      return {
        valid: false,
        entries: entries.length,
        first_bad_line: index + 1,
        reason: `entry hash mismatch on line ${index + 1}`,
      };
    }
    previousHash = entry.entry_hash;
  }

  return {
    valid: true,
    entries: entries.length,
    latest_hash: previousHash,
  };
}

export async function readTeamLedger(projectRoot: string): Promise<TeamLedgerEntry[]> {
  const file = teamLedgerPath(projectRoot);
  const contents = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });

  return contents
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as TeamLedgerEntry);
}

export function teamLedgerPath(projectRoot: string): string {
  return path.join(projectRoot, ".agent-bridge", "team-ledger.jsonl");
}

async function latestEntryHash(projectRoot: string): Promise<string> {
  const entries = await readTeamLedger(projectRoot);
  return entries.at(-1)?.entry_hash ?? "genesis";
}

function hashEntry(value: Omit<TeamLedgerEntry, "entry_hash">): string {
  return crypto.createHash("sha256").update(stableStringify(value)).digest("hex");
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
