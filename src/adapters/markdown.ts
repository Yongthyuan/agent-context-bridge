import { readFile } from "node:fs/promises";

import { findFiles, latestModifiedIso, sessionIdFromPath } from "./sessionFiles.ts";
import type { AgentAdapter, DetectedSession } from "./types.ts";
import { installHookFallback } from "../hooks.ts";
import { renderPacket } from "../packet.ts";
import type { AgentId, CanonicalOp, NormalizedEvent, ProjectIdentity, RawRef } from "../types.ts";

export interface MarkdownAdapterOptions {
  id: AgentId;
  displayName: string;
  extensions: string[];
  classifyTool(toolName: string): CanonicalOp;
}

export function createMarkdownAdapter(options: MarkdownAdapterOptions): AgentAdapter {
  return {
    id: options.id,
    displayName: options.displayName,

    async detectSessions(project, detectOptions = {}) {
      const files = await findFiles(detectOptions.sessionRoots ?? [], options.extensions);
      const sessions = await Promise.all(files.map((file) => detectMarkdownSession(file, project, options)));
      return sessions.sort((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""));
    },

    async parseSession(session) {
      const contents = await readFile(session.native_path, "utf8");
      return parseMarkdownSession(session, contents, options);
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

async function detectMarkdownSession(
  nativePath: string,
  project: ProjectIdentity,
  options: MarkdownAdapterOptions,
): Promise<DetectedSession> {
  const contents = await readFile(nativePath, "utf8").catch(() => "");
  const projectMatched = containsProjectIdentity(contents, project);
  const title = firstSectionBody(contents, "User") ?? sessionIdFromPath(nativePath);

  return {
    source_agent: options.id,
    id: sessionIdFromPath(nativePath),
    title: title.slice(0, 80),
    native_path: nativePath,
    last_active_at: await latestModifiedIso(nativePath),
    project_match: projectMatched ? "exact" : "unknown",
    confidence: projectMatched ? 0.8 : 0.35,
  };
}

function parseMarkdownSession(session: DetectedSession, contents: string, options: MarkdownAdapterOptions): NormalizedEvent[] {
  return markdownSections(contents)
    .filter((section) => section.headingLevel === 2)
    .map((section) => sectionEvent(session, section, options));
}

function sectionEvent(session: DetectedSession, section: MarkdownSection, options: MarkdownAdapterOptions): NormalizedEvent {
  const heading = section.heading.toLowerCase();
  const timestamp = undefined;

  if (heading === "session start") {
    return event(options.id, session, section.line, "session.start", section.body || `${options.displayName} session started.`, {}, timestamp);
  }

  if (heading === "user") {
    return event(options.id, session, section.line, "user.message", section.body || "User message", { role: "user" }, timestamp);
  }

  if (heading === "assistant") {
    return event(options.id, session, section.line, "assistant.message", section.body || "Assistant message", { role: "assistant" }, timestamp);
  }

  if (heading.startsWith("tool:")) {
    const toolName = section.heading.slice("Tool:".length).trim() || "unknown";
    const metadata = metadataFromBody(toolName, section.body);
    return event(options.id, session, section.line, options.classifyTool(toolName), summarizeTool(toolName, metadata), metadata, timestamp);
  }

  if (heading.includes("compact")) {
    return event(options.id, session, section.line, "context.compact", section.body || `${options.displayName} context compacted.`, {}, timestamp);
  }

  return event(options.id, session, section.line, "assistant.message", section.body || `${section.heading}: empty section`, { section: section.heading }, timestamp);
}

function event(
  agent: AgentId,
  session: DetectedSession,
  line: number,
  canonicalOp: CanonicalOp,
  summary: string,
  metadata: Record<string, unknown>,
  timestamp?: string,
): NormalizedEvent {
  return {
    schema_version: "1.0",
    id: `${agent}_${session.id}_${line}_0`,
    source_agent: agent,
    session_id: session.id,
    timestamp,
    canonical_op: canonicalOp,
    summary,
    raw_ref: rawRef(agent, session, line),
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

interface MarkdownSection {
  heading: string;
  headingLevel: number;
  body: string;
  line: number;
}

function markdownSections(contents: string): MarkdownSection[] {
  const lines = contents.split(/\r?\n/);
  const sections: MarkdownSection[] = [];
  let current: Omit<MarkdownSection, "body"> & { bodyLines: string[] } | undefined;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const match = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (match) {
      if (current) {
        sections.push({
          heading: current.heading,
          headingLevel: current.headingLevel,
          line: current.line,
          body: current.bodyLines.join("\n").trim(),
        });
      }
      current = {
        heading: match[2],
        headingLevel: match[1].length,
        line: index + 1,
        bodyLines: [],
      };
    } else if (current) {
      current.bodyLines.push(line);
    }
  }

  if (current) {
    sections.push({
      heading: current.heading,
      headingLevel: current.headingLevel,
      line: current.line,
      body: current.bodyLines.join("\n").trim(),
    });
  }

  return sections;
}

function metadataFromBody(toolName: string, body: string): Record<string, unknown> {
  const metadata: Record<string, unknown> = {
    tool_name: toolName,
  };

  for (const line of body.split(/\r?\n/)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*):\s*(.+)$/.exec(line.trim());
    if (!match) continue;
    const [, key, value] = match;
    metadata[key] = value;
    if (key === "command" || key === "cmd") metadata.command = value;
    if (key === "file_path" || key === "path") metadata.file_path = value;
  }

  return metadata;
}

function summarizeTool(toolName: string, metadata: Record<string, unknown>): string {
  if (typeof metadata.command === "string") return `${toolName}: ${metadata.command}`;
  if (typeof metadata.file_path === "string") return `${toolName}: ${metadata.file_path}`;
  return `${toolName}: ${JSON.stringify(metadata)}`;
}

function firstSectionBody(contents: string, heading: string): string | undefined {
  return markdownSections(contents).find((section) => section.heading.toLowerCase() === heading.toLowerCase())?.body;
}

function containsProjectIdentity(contents: string, project: ProjectIdentity): boolean {
  return [project.canonical_path, project.git_root, project.cwd, ...(project.path_aliases ?? [])]
    .filter(Boolean)
    .some((value) => contents.includes(value as string));
}

