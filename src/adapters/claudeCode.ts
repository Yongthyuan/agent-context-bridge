import { readFile } from "node:fs/promises";

import { findJsonlFiles, latestModifiedIso, sessionIdFromPath } from "./sessionFiles.ts";
import type { AgentAdapter, DetectedSession } from "./types.ts";
import { installHookFallback } from "../hooks.ts";
import { renderPacket } from "../packet.ts";
import { readJsonl, type JsonlRecord } from "../parsers/jsonl.ts";
import type { StubResult } from "../stub.ts";
import type { CanonicalOp, NormalizedEvent, ProjectIdentity, RawRef } from "../types.ts";

export const claudeCodeAdapter: AgentAdapter = {
  id: "claude_code",
  displayName: "Claude Code",

  async detectSessions(project, options = {}) {
    const roots = options.sessionRoots ?? [];
    const files = await findJsonlFiles(roots);
    const sessions = await Promise.all(files.map((file) => detectClaudeSession(file, project)));
    return sessions.sort((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""));
  },

  async parseSession(session) {
    const records = await readJsonl(session.native_path);
    return records.flatMap((record) => parseClaudeRecord(session, record));
  },

  async renderPacket(input) {
    return renderPacket({ sourceAgent: "claude_code", ...input });
  },

  async installHooks(project) {
    return installHookFallback("claude_code", project);
  },

  async createStub(): Promise<StubResult> {
    return {
      created: false,
      warning: "Native stub creation must be explicitly enabled through bridge config.",
    };
  },
};

async function detectClaudeSession(nativePath: string, project: ProjectIdentity): Promise<DetectedSession> {
  const contents = await readFile(nativePath, "utf8").catch(() => "");
  const projectMatched = containsProjectIdentity(contents, project);
  const title = firstUserText(contents) ?? sessionIdFromPath(nativePath);

  return {
    source_agent: "claude_code",
    id: sessionIdFromPath(nativePath),
    title,
    native_path: nativePath,
    last_active_at: await latestModifiedIso(nativePath),
    project_match: projectMatched ? "exact" : "unknown",
    confidence: projectMatched ? 0.9 : 0.4,
  };
}

function parseClaudeRecord(session: DetectedSession, record: JsonlRecord): NormalizedEvent[] {
  if (record.parse_error) {
    return [
      event(session, record, 0, "assistant.message", `Malformed JSONL line ${record.line}: ${record.parse_error}`, {
        parse_error: record.parse_error,
        raw_excerpt: record.raw.slice(0, 200),
      }),
    ];
  }

  const value = record.value;
  const type = asString(value.type);
  const message = asRecord(value.message);
  const timestamp = asString(value.timestamp);
  const events: NormalizedEvent[] = [];

  if (isCompactRecord(value)) {
    return [event(session, record, 0, "context.compact", asString(value.summary) ?? "Conversation compacted.", { raw: value }, timestamp)];
  }

  if (type === "user" || asString(message?.role) === "user") {
    const summary = extractText(message?.content ?? value.content) || "User message";
    return [event(session, record, 0, "user.message", summary, { role: "user" }, timestamp)];
  }

  if (type !== "assistant" && asString(message?.role) !== "assistant") {
    return [];
  }

  const content = Array.isArray(message?.content) ? message.content : [message?.content].filter(Boolean);
  let contentIndex = 0;

  for (const part of content) {
    const partRecord = asRecord(part);
    if (partRecord?.type === "text") {
      const text = extractText(partRecord);
      if (text) {
        events.push(event(session, record, contentIndex, "assistant.message", text, { role: "assistant" }, timestamp));
        contentIndex++;
      }
      continue;
    }

    if (partRecord?.type === "tool_use") {
      events.push(toolEvent(session, record, contentIndex, partRecord, timestamp));
      contentIndex++;
    }
  }

  return events;
}

function toolEvent(
  session: DetectedSession,
  record: JsonlRecord,
  index: number,
  part: Record<string, unknown>,
  timestamp?: string,
): NormalizedEvent {
  const toolName = asString(part.name) ?? "unknown";
  const input = asRecord(part.input) ?? {};
  const canonicalOp = canonicalClaudeTool(toolName);
  const metadata: Record<string, unknown> = {
    tool_name: toolName,
    input,
  };

  if (typeof input.command === "string") {
    metadata.command = input.command;
  }
  if (typeof input.file_path === "string") {
    metadata.file_path = input.file_path;
  }
  if (Array.isArray(input.todos)) {
    metadata.todos = input.todos;
  }

  return event(session, record, index, canonicalOp, summarizeTool(toolName, input), metadata, timestamp);
}

function canonicalClaudeTool(toolName: string): CanonicalOp {
  if (toolName === "Bash") return "shell.exec";
  if (toolName === "Read") return "file.read";
  if (toolName === "Grep" || toolName === "Glob") return "file.search";
  if (toolName === "Edit" || toolName === "MultiEdit" || toolName === "Write") return "file.modify";
  if (toolName === "TodoWrite") return "task.plan";
  if (toolName === "Task") return "agent.delegate";
  if (toolName.startsWith("mcp__") || toolName.toLowerCase().includes("mcp")) return "mcp.call";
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
    id: `claude_${session.id}_${record.line}_${index}`,
    source_agent: "claude_code",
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
    agent: "claude_code",
    session_id: session.id,
    path: session.native_path,
    line_start: line,
    line_end: line,
  };
}

function summarizeTool(toolName: string, input: Record<string, unknown>): string {
  if (typeof input.command === "string") return `${toolName}: ${input.command}`;
  if (typeof input.file_path === "string") return `${toolName}: ${input.file_path}`;
  if (typeof input.description === "string") return `${toolName}: ${input.description}`;
  return `${toolName}: ${JSON.stringify(input)}`;
}

function containsProjectIdentity(contents: string, project: ProjectIdentity): boolean {
  return [project.canonical_path, project.git_root, project.cwd, ...(project.path_aliases ?? [])]
    .filter(Boolean)
    .some((value) => contents.includes(value as string));
}

function firstUserText(contents: string): string | undefined {
  for (const line of contents.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const value = parseJsonObject(line);
    if (!value) continue;
    const message = asRecord(value.message);
    if (value.type === "user" || message?.role === "user") {
      return extractText(message?.content ?? value.content).slice(0, 80);
    }
  }
  return undefined;
}

function isCompactRecord(value: Record<string, unknown>): boolean {
  if (value.type === "compact" || value.type === "context_compact") return true;
  const summary = asString(value.summary);
  return Boolean(summary?.toLowerCase().includes("compact"));
}

function extractText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(extractText).filter(Boolean).join("\n");
  const record = asRecord(value);
  if (!record) return "";
  if (typeof record.text === "string") return record.text;
  if (typeof record.content === "string") return record.content;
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
