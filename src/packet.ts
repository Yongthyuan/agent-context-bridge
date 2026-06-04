import type { DetectedSession } from "./adapters/types.ts";
import type { CapabilityRegistry } from "./registry.ts";
import { renderContinuationPrompt } from "./renderers/rendererRegistry.ts";
import type { AgentId, CapabilityMapping, NormalizedEvent, RawRef, TargetAgentId } from "./types.ts";

export interface RenderInput {
  sourceAgent: AgentId;
  targetAgent: TargetAgentId;
  session: DetectedSession;
  events: NormalizedEvent[];
  registry: CapabilityRegistry;
}

export interface BridgePacket {
  schema_version: "1.0";
  source_agent: AgentId;
  target_agent: TargetAgentId;
  original_session: {
    id: string;
    title: string;
    native_path: string;
    project_match: DetectedSession["project_match"];
  };
  session_summary: string;
  timeline_summary: string[];
  tool_mapping_summary: CapabilityMapping[];
  files_touched: string[];
  commands: string[];
  test_results: string[];
  unresolved_tasks: string[];
  compact_loss_report: {
    compacted: boolean;
    boundary_raw_ref?: RawRef;
    explanation: string;
  };
  unmapped_tools: CapabilityMapping[];
  confidence_score: number;
  raw_evidence_refs: RawRef[];
  hook_coverage: "partial";
  fallback: "session_parser";
  continuation_prompt: string;
}

export function renderPacket(input: RenderInput): BridgePacket {
  const toolNames = toolNamesFromEvents(input.events);
  const mappingReport = mappingReportForTarget(input.registry, input.sourceAgent, input.targetAgent, toolNames);
  const compactEvent = input.events.find((event) => event.canonical_op === "context.compact");
  const commands = uniqueStrings(input.events.map((event) => asString(event.metadata.command)));
  const confidenceScore = computeConfidence(input.session.confidence, Boolean(compactEvent), mappingReport.unmapped.length);

  return {
    schema_version: "1.0",
    source_agent: input.sourceAgent,
    target_agent: input.targetAgent,
    original_session: {
      id: input.session.id,
      title: input.session.title,
      native_path: input.session.native_path,
      project_match: input.session.project_match,
    },
    session_summary: summarizeSession(input.session, input.events),
    timeline_summary: input.events.map((event) => `${event.canonical_op}: ${boundText(event.summary, 260)}`),
    tool_mapping_summary: mappingReport.mapped,
    files_touched: filesTouched(input.events),
    commands,
    test_results: commands.filter((command) => /\b(test|pytest|vitest|jest|npm test|pnpm test)\b/i.test(command)),
    unresolved_tasks: unresolvedTasks(input.events),
    compact_loss_report: {
      compacted: Boolean(compactEvent),
      boundary_raw_ref: compactEvent?.raw_ref,
      explanation: compactEvent
        ? "Source session was compacted; confidence is reduced and raw evidence should be checked around the boundary."
        : "No compact boundary was detected in parsed events.",
    },
    unmapped_tools: mappingReport.unmapped,
    confidence_score: confidenceScore,
    raw_evidence_refs: input.events.flatMap((event) => (event.raw_ref ? [event.raw_ref] : [])),
    hook_coverage: "partial",
    fallback: "session_parser",
    continuation_prompt: renderContinuationPrompt({
      targetAgent: input.targetAgent,
      events: input.events,
      unmappedTools: mappingReport.unmapped,
    }),
  };
}

function summarizeSession(session: DetectedSession, events: NormalizedEvent[]): string {
  const firstUser = events.find((event) => event.canonical_op === "user.message");
  return `${boundText(session.title, 120)}: ${boundText(firstUser?.summary ?? `${events.length} normalized events parsed.`, 220)}`;
}

function filesTouched(events: NormalizedEvent[]): string[] {
  return uniqueStrings(events.map((event) => asString(event.metadata.file_path)));
}

function unresolvedTasks(events: NormalizedEvent[]): string[] {
  const tasks: string[] = [];

  for (const event of events) {
    const todos = event.metadata.todos;
    if (!Array.isArray(todos)) {
      continue;
    }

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

function toolNamesFromEvents(events: NormalizedEvent[]): string[] {
  return uniqueStrings(events.map((event) => asString(event.metadata.tool_name)));
}

function mappingReportForTarget(
  registry: CapabilityRegistry,
  sourceAgent: AgentId,
  targetAgent: TargetAgentId,
  toolNames: string[],
) {
  if (targetAgent !== "markdown") {
    return registry.reportForTools(sourceAgent, targetAgent, toolNames);
  }

  return {
    mapped: [],
    unmapped: toolNames.map((sourceTool) => ({
      source_agent: sourceAgent,
      source_tool: sourceTool,
      canonical_op: "assistant.message" as const,
      target_agent: targetAgent,
      equivalence: "unknown" as const,
      replayable: "no" as const,
      risk: "medium" as const,
      explanation: "Markdown renderer preserves this tool as narrative evidence with raw refs.",
    })),
  };
}

function computeConfidence(base: number, compacted: boolean, unmappedCount: number): number {
  const penalty = (compacted ? 0.2 : 0) + Math.min(unmappedCount * 0.05, 0.2);
  return Math.max(0.1, Number((base - penalty).toFixed(2)));
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function boundText(value: string, maxChars: number): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(0, maxChars - 16)).trimEnd()} [truncated]`;
}
