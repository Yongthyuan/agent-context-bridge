import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { AgentId } from "../types.ts";
import type { Phase } from "../ledger.ts";

export type CollabMode = "single_driver" | "multi_driver";

export interface CollabTurn {
  actor: AgentId;
  previous_owner: AgentId;
  owner: AgentId;
  phase: Phase;
  summary: string;
  timestamp: string;
}

export interface CollabSession {
  schema_version: "3.0";
  participants: AgentId[];
  mode: CollabMode;
  owner: AgentId;
  phase: Phase;
  turns: CollabTurn[];
  warnings: string[];
  updated_at: string;
}

export interface StartCollabSessionInput {
  participants: AgentId[];
  mode: CollabMode;
  owner: AgentId;
  phase: Phase;
}

export interface RecordCollabTurnInput {
  actor: AgentId;
  owner: AgentId;
  phase: Phase;
  summary: string;
}

export async function startCollabSession(projectRoot: string, input: StartCollabSessionInput): Promise<CollabSession> {
  const now = new Date().toISOString();
  const session: CollabSession = {
    schema_version: "3.0",
    participants: uniqueAgents(input.participants),
    mode: input.mode,
    owner: input.owner,
    phase: input.phase,
    turns: [],
    warnings: [],
    updated_at: now,
  };
  validateParticipant(session, input.owner);
  await writeCollabSession(projectRoot, session);
  return session;
}

export async function getCollabStatus(projectRoot: string): Promise<CollabSession> {
  const file = collabSessionPath(projectRoot);
  const contents = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });

  if (!contents.trim()) {
    return {
      schema_version: "3.0",
      participants: [],
      mode: "single_driver",
      owner: "codex",
      phase: "planning",
      turns: [],
      warnings: ["No collaboration session has been started."],
      updated_at: new Date(0).toISOString(),
    };
  }

  return JSON.parse(contents) as CollabSession;
}

export async function recordCollabTurn(projectRoot: string, input: RecordCollabTurnInput): Promise<CollabSession> {
  const session = await getCollabStatus(projectRoot);
  validateParticipant(session, input.actor);
  validateParticipant(session, input.owner);
  const previousOwner = session.owner;
  const warnings = [...session.warnings];
  if (session.mode === "single_driver" && input.actor !== previousOwner) {
    warnings.push(`non-owner turn: ${input.actor} changed owner while ${previousOwner} was active`);
  }

  const turn: CollabTurn = {
    actor: input.actor,
    previous_owner: previousOwner,
    owner: input.owner,
    phase: input.phase,
    summary: input.summary,
    timestamp: new Date().toISOString(),
  };
  const next: CollabSession = {
    ...session,
    owner: input.owner,
    phase: input.phase,
    turns: [...session.turns, turn],
    warnings,
    updated_at: turn.timestamp,
  };
  await writeCollabSession(projectRoot, next);
  return next;
}

export function collabSessionPath(projectRoot: string): string {
  return path.join(projectRoot, ".agent-bridge", "collab", "session.json");
}

async function writeCollabSession(projectRoot: string, session: CollabSession): Promise<void> {
  const file = collabSessionPath(projectRoot);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(session, null, 2)}\n`, "utf8");
}

function validateParticipant(session: CollabSession, agent: AgentId): void {
  if (session.participants.length > 0 && !session.participants.includes(agent)) {
    throw new Error(`${agent} is not a collaboration participant.`);
  }
}

function uniqueAgents(agents: AgentId[]): AgentId[] {
  return [...new Set(agents)];
}
