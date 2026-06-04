import { claudeCodeAdapter } from "../adapters/claudeCode.ts";
import { codexAdapter } from "../adapters/codex.ts";
import { aiderAdapter } from "../adapters/aider.ts";
import { cursorAdapter } from "../adapters/cursor.ts";
import { geminiCliAdapter } from "../adapters/geminiCli.ts";
import { opencodeAdapter } from "../adapters/opencode.ts";
import type { AgentAdapter } from "../adapters/types.ts";
import type { AgentId } from "../types.ts";
import { builtInAgentDefinitions } from "./agentRegistry.ts";

const ADAPTERS: Partial<Record<AgentId, AgentAdapter>> = {
  claude_code: claudeCodeAdapter,
  codex: codexAdapter,
  gemini_cli: geminiCliAdapter,
  opencode: opencodeAdapter,
  cursor: cursorAdapter,
  aider: aiderAdapter,
};

export function adapterForAgent(agentId: AgentId): AgentAdapter | undefined {
  return ADAPTERS[agentId];
}

export function availableAdapters(): AgentAdapter[] {
  return builtInAgentDefinitions().flatMap((agent) => {
    const adapter = adapterForAgent(agent.id);
    return adapter ? [adapter] : [];
  });
}

export function availableAdapterAgentIds(): AgentId[] {
  return availableAdapters().map((adapter) => adapter.id);
}
