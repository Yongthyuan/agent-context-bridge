import { readFile } from "node:fs/promises";

import { findJsonlFiles, latestModifiedIso, sessionIdFromPath } from "./sessionFiles.ts";
import type { AgentAdapter, DetectedSession } from "./types.ts";
import { installHookFallback } from "../hooks.ts";
import { renderPacket } from "../packet.ts";
import { readJsonl, type JsonlRecord } from "../parsers/jsonl.ts";
import type { AgentId, CanonicalOp, NormalizedEvent, ProjectIdentity, RawRef } from "../types.ts";

export interface StructuredJsonlAdapterOptions {
  id: AgentId;
  displayName: string;
  classifyTool(toolName: string): CanonicalOp;
}

export function createStructuredJsonlAdapter(options: StructuredJsonlAdapterOptions): AgentAdapter {
  return {
    id: options.id,
    displayName: options.displayName,

    async detectSessions(project, detectOptions = {}) {
      const files = await findJsonlFiles(detectOptions.sessionRoots ?? []);
      const sessions = await Promise.all(files.map((file) => detectStructuredSession(file, project, options)));
      return sessions.sort((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""));
    },

    async parseSession(session) {
      const records = await readJsonl(session.native_path);
      return records.map((record) => parseStructuredRecord(session, record, options));
    },

    async renderPacket(input) {
      return renderPacket({ sourceAgent: options.id, ...input });
    },

    async installHooks(project) {
      return installHookFallback(options.id, project);
    },

    async createStub() {
      return {
        created: false,
        warning: "Native stub creation must be explicitly enabled through bridge config.",
      };
    },
  };
}

async function detectStructuredSession(
  nativePath: string,
  project: ProjectIdentity,
  options: StructuredJsonlAdapterOptions,
): Promise<DetectedSession> {
  const contents = await readFile(nativePath, "utf8").catch(() => "");
  const projectMatched = containsProjectIdentity(contents, project);
  const title = firstTitle(contents) ?? sessionIdFromPath(nativePath);

  return {
    source_agent: options.id,
    id: sessionIdFromPath(nativePath),
    title,
    native_path: nativePath,
    last_active_at: await latestModifiedIso(nativePath),
    project_match: projectMatched ? "exact" : "unknown",
    confidence: projectMatched ? 0.85 : 0.35,
  };
}

function parseStructuredRecord(
  session: DetectedSession,
  record: JsonlRecord,
  options: StructuredJsonlAdapterOptions,
): NormalizedEvent {
  if (record.parse_error) {
    return event(options.id, session, record, "assistant.message", `Malformed JSONL line ${record.line}: ${record.parse_error}`, {
      parse_error: record.parse_error,
      raw_excerpt: record.raw.slice(0, 200),
    });
  }

  const outer = record.value;
  const payload = asRecord(outer.payload) ?? outer;
  const type = recordType(outer, payload);
  const timestamp = asString(outer.timestamp) ?? asString(payload.timestamp) ?? asString(outer.time) ?? asString(payload.time);
  const role = asString(payload.role) ?? asString(outer.role);

  if (isSessionStart(type)) {
    return event(options.id, session, record, "session.start", extractText(payload.title) || extractText(payload.name) || `${options.displayName} session started.`, { payload }, timestamp);
  }

  if (isCompact(type, payload)) {
    return event(options.id, session, record, "context.compact", extractText(payload.summary) || `${options.displayName} context compacted.`, { payload }, timestamp);
  }

  if (role === "user" || role === "assistant") {
    return event(
      options.id,
      session,
      record,
      role === "user" ? "user.message" : "assistant.message",
      messageText(payload) || `${role} message`,
      { role },
      timestamp,
    );
  }

  if (isToolRecord(type)) {
    return toolEvent(options.id, session, record, payload, options.classifyTool, timestamp);
  }

  return event(options.id, session, record, "assistant.message", summarizeUnknown(type, payload), { raw: payload }, timestamp);
}

function toolEvent(
  agent: AgentId,
  session: DetectedSession,
  record: JsonlRecord,
  payload: Record<string, unknown>,
  classifyTool: (toolName: string) => CanonicalOp,
  timestamp?: string,
): NormalizedEvent {
  const toolName = asString(payload.tool) ?? asString(payload.name) ?? asString(payload.command_name) ?? "unknown";
  const input = parseObject(payload.input) ?? parseObject(payload.args) ?? parseObject(payload.arguments) ?? {};
  const metadata: Record<string, unknown> = {
    tool_name: toolName,
    input,
  };
  const command = asString(input.command) ?? asString(input.cmd);
  const filePath = asString(input.file_path) ?? asString(input.path);

  if (command) metadata.command = command;
  if (filePath) metadata.file_path = filePath;

  return event(agent, session, record, classifyTool(toolName), summarizeTool(toolName, input), metadata, timestamp);
}

function event(
  agent: AgentId,
  session: DetectedSession,
  record: JsonlRecord,
  canonicalOp: CanonicalOp,
  summary: string,
  metadata: Record<string, unknown>,
  timestamp?: string,
): NormalizedEvent {
  return {
    schema_version: "1.0",
    id: `${agent}_${session.id}_${record.line}_0`,
    source_agent: agent,
    session_id: session.id,
    timestamp,
    canonical_op: canonicalOp,
    summary,
    raw_ref: rawRef(agent, session, record.line),
    metadata,
  };
}

function rawRef(agent: AgentId, session: DetectedSession, line: number): RawRef {
  return {
    agent,
    session_id: session.id,
    path: session.native_path,
    line_start: line,
    line_end: line,
  };
}

function recordType(outer: Record<string, unknown>, payload: Record<string, unknown>): string {
  return (
    asString(payload.type) ??
    asString(payload.kind) ??
    asString(payload.event) ??
    asString(outer.type) ??
    asString(outer.kind) ??
    asString(outer.event) ??
    ""
  );
}

function isSessionStart(type: string): boolean {
  return ["session", "session_start", "session.start", "start"].includes(type);
}

function isCompact(type: string, payload: Record<string, unknown>): boolean {
  return type.toLowerCase().includes("compact") || extractText(payload.summary).toLowerCase().includes("compact");
}

function isToolRecord(type: string): boolean {
  return ["tool", "tool_call", "function_call"].includes(type);
}

function firstTitle(contents: string): string | undefined {
  for (const line of contents.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const outer = parseJsonObject(line);
    if (!outer) continue;
    const payload = asRecord(outer.payload) ?? outer;
    const title = extractText(payload.title) || extractText(payload.name);
    if (title) return title.slice(0, 80);
    const role = asString(payload.role) ?? asString(outer.role);
    if (role === "user") return messageText(payload).slice(0, 80);
  }
  return undefined;
}

function containsProjectIdentity(contents: string, project: ProjectIdentity): boolean {
  return [project.canonical_path, project.git_root, project.cwd, ...(project.path_aliases ?? [])]
    .filter(Boolean)
    .some((value) => contents.includes(value as string));
}

function messageText(payload: Record<string, unknown>): string {
  return extractText(payload.content) || extractText(payload.message) || extractText(payload.text);
}

function summarizeTool(toolName: string, input: Record<string, unknown>): string {
  const command = asString(input.command) ?? asString(input.cmd);
  const filePath = asString(input.file_path) ?? asString(input.path);
  if (command) return `${toolName}: ${command}`;
  if (filePath) return `${toolName}: ${filePath}`;
  if (typeof input.pattern === "string") return `${toolName}: ${input.pattern}`;
  return `${toolName}: ${JSON.stringify(input)}`;
}

function summarizeUnknown(type: string, payload: Record<string, unknown>): string {
  const label = type || "unknown";
  return `Unknown ${label}: ${JSON.stringify(payload).slice(0, 180)}`;
}

function parseObject(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "string" && value.trim()) {
    return parseJsonObject(value);
  }
  return asRecord(value);
}

function extractText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(extractText).filter(Boolean).join("\n");
  const record = asRecord(value);
  if (!record) return "";
  if (typeof record.text === "string") return record.text;
  if (typeof record.content === "string") return record.content;
  if (typeof record.message === "string") return record.message;
  if (typeof record.summary === "string") return record.summary;
  if (typeof record.title === "string") return record.title;
  if (typeof record.name === "string") return record.name;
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
