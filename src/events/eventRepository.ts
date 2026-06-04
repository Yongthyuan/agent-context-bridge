import { adapterForAgent } from "../agents/adapterRegistry.ts";
import { detectSessions, type BridgeServiceContext } from "../service.ts";
import type { AgentId, NormalizedEvent } from "../types.ts";

export interface LoadEventsOptions {
  agent?: AgentId;
  sessionId?: string;
}

export async function loadNormalizedEvents(context: BridgeServiceContext, options: LoadEventsOptions = {}): Promise<NormalizedEvent[]> {
  const sessions = await detectSessions(context, options.agent);
  const filteredSessions = options.sessionId ? sessions.filter((session) => session.id === options.sessionId) : sessions;
  const events: NormalizedEvent[] = [];

  for (const session of filteredSessions) {
    const adapter = adapterForAgent(session.source_agent);
    if (!adapter) {
      continue;
    }
    events.push(...(await adapter.parseSession(session)));
  }

  return events.sort(compareEvents);
}

function compareEvents(a: NormalizedEvent, b: NormalizedEvent): number {
  return (
    (a.timestamp ?? "").localeCompare(b.timestamp ?? "") ||
    a.source_agent.localeCompare(b.source_agent) ||
    a.session_id.localeCompare(b.session_id) ||
    (a.raw_ref?.line_start ?? 0) - (b.raw_ref?.line_start ?? 0)
  );
}

