import { commandsFromEvents, filesTouched, markdownContinuationPrompt, unmappedToolNames } from "./markdownRenderer.ts";
import type { CapabilityMapping, NormalizedEvent, TargetAgentId } from "../types.ts";

export interface RenderContinuationPromptInput {
  targetAgent: TargetAgentId;
  events: NormalizedEvent[];
  unmappedTools: CapabilityMapping[];
}

type PromptRenderer = (input: Omit<RenderContinuationPromptInput, "targetAgent">) => string;

const RENDERERS: Partial<Record<TargetAgentId, PromptRenderer>> = {
  codex: ({ events, unmappedTools }) => {
    const commands = commandsFromEvents(events);
    const files = filesTouched(events);
    return [
      "Continue this handoff in Codex.",
      `Review files through apply_patch semantics: ${files.join(", ") || "no files detected"}.`,
      `Run or inspect shell/test commands: ${commands.join(", ") || "none detected"}.`,
      "Use git diff verification before claiming file changes are complete.",
      "Claude Task entries are narrative-only unless an explicit Codex subagent mapping is available.",
      `Unmapped tools requiring raw evidence review: ${unmappedToolNames(unmappedTools)}.`,
    ].join("\n");
  },

  claude_code: ({ events, unmappedTools }) => {
    const commands = commandsFromEvents(events);
    const files = filesTouched(events);
    return [
      "Continue this handoff in Claude Code.",
      `Interpret Codex apply_patch file changes as Edit/MultiEdit work: ${files.join(", ") || "no files detected"}.`,
      "Preserve Codex update_plan state with TodoWrite before continuing.",
      `Review shell/test outputs and rerun commands when needed: ${commands.join(", ") || "none detected"}.`,
      `Unmapped tools requiring raw evidence review: ${unmappedToolNames(unmappedTools)}.`,
    ].join("\n");
  },

  gemini_cli: ({ events, unmappedTools }) => agentPrompt("Gemini CLI", events, unmappedTools),
  opencode: ({ events, unmappedTools }) => agentPrompt("opencode", events, unmappedTools),
  cursor: ({ events, unmappedTools }) => agentPrompt("Cursor", events, unmappedTools),
  aider: ({ events, unmappedTools }) => agentPrompt("Aider", events, unmappedTools),
  markdown: markdownContinuationPrompt,
};

export function renderContinuationPrompt(input: RenderContinuationPromptInput): string {
  const renderer = RENDERERS[input.targetAgent] ?? markdownContinuationPrompt;
  return renderer({
    events: input.events,
    unmappedTools: input.unmappedTools,
  });
}

function agentPrompt(displayName: string, events: NormalizedEvent[], unmappedTools: CapabilityMapping[]): string {
  const commands = commandsFromEvents(events);
  const files = filesTouched(events);
  return [
    `Continue this handoff in ${displayName}.`,
    `Use semantic replay for file changes: ${files.join(", ") || "no files detected"}.`,
    `Rerun or inspect commands before trusting prior results: ${commands.join(", ") || "none detected"}.`,
    "Do not claim native resume equivalence; continue from this bridge packet and raw evidence refs.",
    `Review unmapped tools through raw evidence: ${unmappedToolNames(unmappedTools)}.`,
  ].join("\n");
}

