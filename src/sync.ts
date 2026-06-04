import { appendLedgerEvent, type LedgerEvent, type Phase, readLedgerEvents } from "./ledger.ts";
import type { AgentId } from "./types.ts";

export interface SyncConflict {
  file: string;
  agents: AgentId[];
  event_ids: string[];
  explanation: string;
}

export interface SyncStatus {
  phase_owner?: {
    phase: Phase;
    owner: AgentId;
  };
  latest_events: LedgerEvent[];
  conflicts: SyncConflict[];
  hook_coverage: "partial";
  fallback: "session_parser";
  watch_strategy: "polling" | "hooks+polling";
}

export async function setPhaseOwner(projectRoot: string, phase: Phase, owner: AgentId): Promise<LedgerEvent> {
  return appendLedgerEvent(projectRoot, {
    kind: "phase.set",
    agent: owner,
    owner,
    phase,
    summary: `Phase owner set: ${phase} -> ${owner}`,
    files: [],
    commands: [],
    result: "info",
    next_actions: [],
  });
}

export async function getSyncStatus(projectRoot: string): Promise<SyncStatus> {
  const events = await readLedgerEvents(projectRoot);
  const phaseOwnerEvent = [...events].reverse().find((event) => event.kind === "phase.set" && event.owner);

  return {
    phase_owner: phaseOwnerEvent?.owner ? { phase: phaseOwnerEvent.phase, owner: phaseOwnerEvent.owner } : undefined,
    latest_events: events.slice(-5),
    conflicts: detectConflicts(events),
    hook_coverage: "partial",
    fallback: "session_parser",
    watch_strategy: watchStrategyForProject(projectRoot),
  };
}

export function watchStrategyForProject(projectRoot: string): "polling" | "hooks+polling" {
  return projectRoot.startsWith("/mnt/") ? "polling" : "hooks+polling";
}

export function detectConflicts(events: LedgerEvent[]): SyncConflict[] {
  const latestByFile = new Map<string, LedgerEvent>();
  const conflicts = new Map<string, SyncConflict>();

  for (const event of events) {
    if (event.kind === "phase.set") {
      continue;
    }

    for (const file of event.files) {
      const previous = latestByFile.get(file);
      if (previous && previous.agent !== event.agent) {
        conflicts.set(file, {
          file,
          agents: uniqueAgents([previous.agent, event.agent]),
          event_ids: [previous.event_id, event.event_id],
          explanation: `Both ${previous.agent} and ${event.agent} reported edits to ${file} in the current ledger window.`,
        });
      }
      latestByFile.set(file, event);
    }
  }

  return [...conflicts.values()];
}

function uniqueAgents(agents: AgentId[]): AgentId[] {
  return [...new Set(agents)];
}
