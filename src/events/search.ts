import type { AgentId, CanonicalOp, NormalizedEvent, RawRef } from "../types.ts";

export interface SearchOptions {
  query: string;
  agent?: AgentId;
  op?: CanonicalOp;
  tool?: string;
  limit?: number;
}

export interface SearchResult {
  source_agent: AgentId;
  session_id: string;
  canonical_op: CanonicalOp;
  summary: string;
  snippet: string;
  score: number;
  raw_ref?: RawRef;
}

export function searchEvents(events: NormalizedEvent[], options: SearchOptions): SearchResult[] {
  const query = options.query.trim().toLowerCase();
  if (!query) return [];

  return events
    .filter((event) => !options.agent || event.source_agent === options.agent)
    .filter((event) => !options.op || event.canonical_op === options.op)
    .filter((event) => !options.tool || String(event.metadata.tool_name ?? "").toLowerCase() === options.tool.toLowerCase())
    .map((event) => scoreEvent(event, query))
    .filter((result): result is SearchResult => Boolean(result))
    .sort((a, b) => b.score - a.score || (a.raw_ref?.line_start ?? 0) - (b.raw_ref?.line_start ?? 0))
    .slice(0, normalizeLimit(options.limit));
}

function scoreEvent(event: NormalizedEvent, query: string): SearchResult | undefined {
  const summary = event.summary;
  const metadata = JSON.stringify(event.metadata);
  const haystack = `${summary}\n${metadata}`.toLowerCase();
  if (!haystack.includes(query)) return undefined;

  const summaryMatches = summary.toLowerCase().includes(query);
  const metadataMatches = metadata.toLowerCase().includes(query);
  const score = (summaryMatches ? 2 : 0) + (metadataMatches ? 2 : 0);

  return {
    source_agent: event.source_agent,
    session_id: event.session_id,
    canonical_op: event.canonical_op,
    summary: boundText(event.summary, 220),
    snippet: snippetFor(`${summary}\n${metadata}`, query),
    score,
    raw_ref: event.raw_ref,
  };
}

function snippetFor(value: string, query: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  const index = normalized.toLowerCase().indexOf(query);
  if (index < 0) return boundText(normalized, 180);
  const start = Math.max(0, index - 60);
  const end = Math.min(normalized.length, index + query.length + 80);
  const prefix = start > 0 ? "... " : "";
  const suffix = end < normalized.length ? " ..." : "";
  return `${prefix}${normalized.slice(start, end).trim()}${suffix}`;
}

function normalizeLimit(limit: number | undefined): number {
  if (!limit || !Number.isFinite(limit) || limit < 1) return 20;
  return Math.min(Math.trunc(limit), 100);
}

function boundText(value: string, maxChars: number): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(0, maxChars - 16)).trimEnd()} [truncated]`;
}

