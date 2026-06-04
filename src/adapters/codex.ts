import { readFile } from "node:fs/promises";

import { findJsonlFiles, latestModifiedIso, sessionIdFromPath } from "./sessionFiles.ts";
import type { AgentAdapter, DetectedSession } from "./types.ts";
import { installHookFallback } from "../hooks.ts";
import { renderPacket } from "../packet.ts";
import { readJsonl, type JsonlRecord } from "../parsers/jsonl.ts";
import type { StubResult } from "../stub.ts";
import type { CanonicalOp, NormalizedEvent, ProjectIdentity, RawRef } from "../types.ts";

export const codexAdapter: AgentAdapter = {
  id: "codex",
  displayName: "Codex",

  async detectSessions(project, options = {}) {
    const roots = options.sessionRoots ?? [];
    const files = await findJsonlFiles(roots);
    const sessions = await Promise.all(files.map((file) => detectCodexSession(file, project)));
    return sessions.sort((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""));
  },

  async parseSession(session) {
    const records = await readJsonl(session.native_path);
    return records.flatMap((record) => parseCodexRecord(session, record));
  },

  async renderPacket(input) {
    return renderPacket({ sourceAgent: "codex", ...input });
  },

  async installHooks(project) {
    return installHookFallback("codex", project);
  },

  async createStub(): Promise<StubResult> {
    return {
      created: false,
      warning: "Native stub creation must be explicitly enabled through bridge config.",
    };
  },
};

async function detectCodexSession(nativePath: string, project: ProjectIdentity): Promise<DetectedSession> {
  const contents = await readFile(nativePath, "utf8").catch(() => "");
  const projectMatched = containsProjectIdentity(contents, project);
  const title = firstMessageText(contents) ?? sessionIdFromPath(nativePath);

  return {
    source_agent: "codex",
    id: sessionIdFromPath(nativePath),
    title,
    native_path: nativePath,
    last_active_at: await latestModifiedIso(nativePath),
    project_match: projectMatched ? "exact" : "unknown",
    confidence: projectMatched ? 0.9 : 0.4,
  };
}

function parseCodexRecord(session: DetectedSession, record: JsonlRecord): NormalizedEvent[] {
  if (record.parse_error) {
    return [
      event(session, record, 0, "assistant.message", `Malformed JSONL line ${record.line}: ${record.parse_error}`, {
        parse_error: record.parse_error,
        raw_excerpt: record.raw.slice(0, 200),
      }),
    ];
  }

  const outer = record.value;
  const payload = asRecord(outer.payload) ?? outer;
  const type = asString(payload.type) ?? asString(outer.type);
  const timestamp = asString(outer.timestamp) ?? asString(payload.timestamp);

  if (type === "session_meta") {
    return [event(session, record, 0, "session.start", "Codex session started.", { payload }, timestamp)];
  }

  if (type === "context_compact" || type === "compact") {
    const summary = extractText(payload.summary) || extractText(payload) || "Codex context compacted.";
    return [event(session, record, 0, "context.compact", summary, { payload }, timestamp)];
  }

  if (type === "message") {
    const role = asString(payload.role);
    const canonicalOp = role === "user" ? "user.message" : "assistant.message";
    return [event(session, record, 0, canonicalOp, extractText(payload.content) || `${role ?? "assistant"} message`, { role }, timestamp)];
  }

  if (type === "function_call") {
    return [functionCallEvent(session, record, payload, timestamp)];
  }

  return [];
}

function functionCallEvent(
  session: DetectedSession,
  record: JsonlRecord,
  payload: Record<string, unknown>,
  timestamp?: string,
): NormalizedEvent {
  const toolName = asString(payload.name) ?? "unknown";
  const args = parseArguments(payload.arguments);
  const metadata: Record<string, unknown> = {
    tool_name: toolName,
    arguments: args,
  };

  if (typeof args.cmd === "string") {
    metadata.command = args.cmd;
  }

  return event(session, record, 0, canonicalCodexTool(toolName), summarizeFunctionCall(toolName, args), metadata, timestamp);
}

function canonicalCodexTool(toolName: string): CanonicalOp {
  if (toolName === "exec_command" || toolName === "shell") return "shell.exec";
  if (toolName === "apply_patch") return "file.modify";
  if (toolName === "update_plan") return "task.plan";
  if (toolName.startsWith("mcp_") || toolName.toLowerCase().includes("mcp")) return "mcp.call";
  return "assistant.message";
}

function event(
  session: DetectedSession,
  record: JsonlRecord,
  index: number,
  canonicalOp: CanonicalOp,
  summary: string,
  metadata: Record<string, unknown>,
  timestamp?: string,
): NormalizedEvent {
  return {
    schema_version: "1.0",
    id: `codex_${session.id}_${record.line}_${index}`,
    source_agent: "codex",
    session_id: session.id,
    timestamp,
    canonical_op: canonicalOp,
    summary,
    raw_ref: rawRef(session, record.line),
    metadata,
  };
}

function rawRef(session: DetectedSession, line: number): RawRef {
  return {
    agent: "codex",
    session_id: session.id,
    path: session.native_path,
    line_start: line,
    line_end: line,
  };
}

function summarizeFunctionCall(toolName: string, args: Record<string, unknown>): string {
  if (typeof args.cmd === "string") return `${toolName}: ${args.cmd}`;
  if (typeof args.patch === "string") return `${toolName}: ${args.patch.slice(0, 80)}`;
  return `${toolName}: ${JSON.stringify(args)}`;
}

function parseArguments(value: unknown): Record<string, unknown> {
  if (typeof value === "string" && value.trim()) {
    return parseJsonObject(value) ?? {};
  }
  return asRecord(value) ?? {};
}

function containsProjectIdentity(contents: string, project: ProjectIdentity): boolean {
  return [project.canonical_path, project.git_root, project.cwd, ...(project.path_aliases ?? [])]
    .filter(Boolean)
    .some((value) => contents.includes(value as string));
}

function firstMessageText(contents: string): string | undefined {
  for (const line of contents.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const outer = parseJsonObject(line);
    if (!outer) continue;
    const payload = asRecord(outer.payload) ?? outer;
    if (payload.type === "message") {
      return extractText(payload.content).slice(0, 80);
    }
  }
  return undefined;
}

function extractText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(extractText).filter(Boolean).join("\n");
  const record = asRecord(value);
  if (!record) return "";
  if (typeof record.text === "string") return record.text;
  if (typeof record.content === "string") return record.content;
  if (typeof record.summary === "string") return record.summary;
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function parseJsonObject(value: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(value) as unknown;
    return asRecord(parsed);
  } catch {
    return undefined;
  }
}
