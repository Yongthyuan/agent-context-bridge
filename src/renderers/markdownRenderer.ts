import type { CapabilityMapping, NormalizedEvent } from "../types.ts";

export interface ContinuationPromptInput {
  events: NormalizedEvent[];
  unmappedTools: CapabilityMapping[];
}

export function markdownContinuationPrompt(input: ContinuationPromptInput): string {
  return [
    "Render this handoff as Markdown evidence.",
    `Summarize files: ${filesTouched(input.events).join(", ") || "no files detected"}.`,
    `Summarize commands: ${commandsFromEvents(input.events).join(", ") || "none detected"}.`,
    "Keep raw refs instead of full transcript text.",
    `Call out unmapped tools for raw refs review: ${unmappedToolNames(input.unmappedTools)}.`,
  ].join("\n");
}

export function commandsFromEvents(events: NormalizedEvent[]): string[] {
  return uniqueStrings(events.map((event) => asString(event.metadata.command)));
}

export function filesTouched(events: NormalizedEvent[]): string[] {
  return uniqueStrings(events.map((event) => asString(event.metadata.file_path)));
}

export function unmappedToolNames(unmappedTools: CapabilityMapping[]): string {
  return unmappedTools.map((tool) => tool.source_tool).join(", ") || "none";
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

