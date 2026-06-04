import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { AgentId } from "./types.ts";

export type Phase = "planning" | "implementation" | "verification" | "review";
export type LedgerResult = "passed" | "failed" | "blocked" | "info";

export interface LedgerEvent {
  schema_version: "1.0";
  event_id: string;
  timestamp: string;
  agent: AgentId;
  phase: Phase;
  summary: string;
  files: string[];
  commands: string[];
  result: LedgerResult;
  next_actions: string[];
  raw_ref?: string;
  kind?: "phase.set" | "activity";
  owner?: AgentId;
}

export type LedgerEventInput = Omit<LedgerEvent, "schema_version" | "event_id" | "timestamp" | "kind"> & {
  kind?: LedgerEvent["kind"];
};

export async function appendLedgerEvent(projectRoot: string, input: LedgerEventInput): Promise<LedgerEvent> {
  const event: LedgerEvent = {
    schema_version: "1.0",
    event_id: `ledger_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 10)}`,
    timestamp: new Date().toISOString(),
    kind: "activity",
    ...input,
  };

  const ledgerPath = ledgerFilePath(projectRoot);
  await mkdir(path.dirname(ledgerPath), { recursive: true });
  await appendFile(ledgerPath, `${JSON.stringify(event)}\n`, "utf8");
  return event;
}

export async function readLedgerEvents(projectRoot: string): Promise<LedgerEvent[]> {
  const ledgerPath = ledgerFilePath(projectRoot);
  const contents = await readFile(ledgerPath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });

  return contents
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as LedgerEvent);
}

export function ledgerFilePath(projectRoot: string): string {
  return path.join(projectRoot, ".agent-bridge", "ledger.jsonl");
}
