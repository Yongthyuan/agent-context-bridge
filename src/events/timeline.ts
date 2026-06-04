import type { AgentId, CanonicalOp, NormalizedEvent, RawRef } from "../types.ts";

export interface TimelineOptions {
  agent?: AgentId;
  sessionId?: string;
  op?: CanonicalOp;
  limit?: number;
}

export interface TimelineEntry {
  source_agent: AgentId;
  session_id: string;
  canonical_op: CanonicalOp;
  summary: string;
  timestamp?: string;
  raw_ref?: RawRef;
  boundary?: "compact";
}

export function buildTimeline(events: NormalizedEvent[], options: TimelineOptions = {}): TimelineEntry[] {
  return events
    .filter((event) => !options.agent || event.source_agent === options.agent)
    .filter((event) => !options.sessionId || event.session_id === options.sessionId)
    .filter((event) => !options.op || event.canonical_op === options.op)
    .slice(0, normalizeLimit(options.limit))
    .map((event) => ({
      source_agent: event.source_agent,
      session_id: event.session_id,
      canonical_op: event.canonical_op,
      summary: boundText(event.summary, 220),
      timestamp: event.timestamp,
      raw_ref: event.raw_ref,
      boundary: event.canonical_op === "context.compact" ? "compact" : undefined,
    }));
}

function normalizeLimit(limit: number | undefined): number {
  if (!limit || !Number.isFinite(limit) || limit < 1) return 50;
  return Math.min(Math.trunc(limit), 200);
}

function boundText(value: string, maxChars: number): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(0, maxChars - 16)).trimEnd()} [truncated]`;
}

