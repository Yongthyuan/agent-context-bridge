import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { loadNormalizedEvents } from "../events/eventRepository.ts";
import { buildTimeline } from "../events/timeline.ts";
import { readLedgerEvents } from "../ledger.ts";
import {
  detectSessions,
  projectIdentityForContext,
  type BridgeServiceContext,
} from "../service.ts";
import type { NormalizedEvent, RawRef } from "../types.ts";

export type ProjectMemoryFormat = "markdown" | "json";

export interface ProjectMemoryExportOptions {
  format: ProjectMemoryFormat;
  output?: string;
}

export interface ProjectMemoryExportResult {
  path: string;
  format: ProjectMemoryFormat;
}

export async function exportProjectMemory(
  context: BridgeServiceContext,
  options: ProjectMemoryExportOptions,
): Promise<ProjectMemoryExportResult> {
  const memory = await buildProjectMemory(context);
  const format = options.format;
  const outputPath = options.output ?? defaultOutputPath(context.projectRoot, format);
  await mkdir(path.dirname(outputPath), { recursive: true });
  const contents = format === "json" ? `${JSON.stringify(memory, null, 2)}\n` : renderMarkdown(memory);
  await writeFile(outputPath, contents, "utf8");
  return { path: outputPath, format };
}

async function buildProjectMemory(context: BridgeServiceContext) {
  const project = await projectIdentityForContext(context);
  const sessions = await detectSessions(context);
  const events = await loadNormalizedEvents(context);
  const ledger = await readLedgerEvents(context.projectRoot);

  return {
    schema_version: "1.0",
    project,
    sessions: sessions.map((session) => ({
      id: session.id,
      source_agent: session.source_agent,
      title: session.title,
      project_match: session.project_match,
      confidence: session.confidence,
      last_active_at: session.last_active_at,
    })),
    timeline: buildTimeline(events, { limit: 100 }),
    files_touched: uniqueStrings(events.map((event) => asString(event.metadata.file_path))),
    commands: uniqueStrings(events.map((event) => asString(event.metadata.command))),
    unresolved_tasks: unresolvedTasks(events),
    compact_boundaries: events
      .filter((event) => event.canonical_op === "context.compact")
      .map((event) => ({
        source_agent: event.source_agent,
        session_id: event.session_id,
        summary: event.summary,
        raw_ref: event.raw_ref,
      })),
    ledger_latest: ledger.slice(-10),
    raw_refs: rawRefs(events),
  };
}

type ProjectMemory = Awaited<ReturnType<typeof buildProjectMemory>>;

function renderMarkdown(memory: ProjectMemory): string {
  return [
    "# Agent Context Bridge Project Memory",
    "",
    "## Project",
    `- Root: ${memory.project.canonical_path}`,
    `- Workspace hash: ${memory.project.workspace_hash}`,
    memory.project.git_root ? `- Git root: ${memory.project.git_root}` : "- Git root: none detected",
    "",
    "## Sessions",
    ...(memory.sessions.length
      ? memory.sessions.map((session) => `- ${session.source_agent}:${session.id} ${session.title} confidence=${session.confidence}`)
      : ["- none detected"]),
    "",
    "## Timeline Summary",
    ...(memory.timeline.length
      ? memory.timeline.map((entry) => `- ${entry.source_agent}:${entry.session_id} ${entry.canonical_op} ${rawLine(entry.raw_ref)} ${entry.summary}`)
      : ["- none detected"]),
    "",
    "## Files Touched",
    ...(memory.files_touched.length ? memory.files_touched.map((file) => `- ${file}`) : ["- none detected"]),
    "",
    "## Commands",
    ...(memory.commands.length ? memory.commands.map((command) => `- ${command}`) : ["- none detected"]),
    "",
    "## Unresolved Tasks",
    ...(memory.unresolved_tasks.length ? memory.unresolved_tasks.map((task) => `- ${task}`) : ["- none detected"]),
    "",
    "## Compact/Loss Boundaries",
    ...(memory.compact_boundaries.length
      ? memory.compact_boundaries.map((boundary) => `- ${boundary.source_agent}:${boundary.session_id} ${rawLine(boundary.raw_ref)} ${boundary.summary}`)
      : ["- none detected"]),
    "",
    "## Latest Ledger Events",
    ...(memory.ledger_latest.length
      ? memory.ledger_latest.map((event) => `- ${event.agent} ${event.phase} ${event.result}: ${event.summary}`)
      : ["- none detected"]),
    "",
    "## Raw refs",
    ...(memory.raw_refs.length ? memory.raw_refs.map((ref) => `- ${ref.agent}:${ref.session_id}:${ref.path}:${ref.line_start ?? "?"}`) : ["- none detected"]),
    "",
  ].join("\n");
}

function defaultOutputPath(projectRoot: string, format: ProjectMemoryFormat): string {
  return path.join(projectRoot, ".agent-bridge", "exports", `project-memory.${format === "json" ? "json" : "md"}`);
}

function unresolvedTasks(events: NormalizedEvent[]): string[] {
  const tasks: string[] = [];
  for (const event of events) {
    const todos = event.metadata.todos;
    if (!Array.isArray(todos)) continue;
    for (const todo of todos) {
      if (!todo || typeof todo !== "object") continue;
      const record = todo as Record<string, unknown>;
      if (record.status !== "completed" && typeof record.content === "string") {
        tasks.push(record.content);
      }
    }
  }
  return uniqueStrings(tasks);
}

function rawRefs(events: NormalizedEvent[]): RawRef[] {
  return events.flatMap((event) => (event.raw_ref ? [event.raw_ref] : []));
}

function rawLine(rawRef: RawRef | undefined): string {
  return rawRef?.line_start ? `line ${rawRef.line_start}` : "line ?";
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

