import type { AgentId } from "../types.ts";

export interface AgentDefinition {
  id: AgentId;
  displayName: string;
  cliAlias: string;
  aliases: string[];
  displayPrefix: string;
  defaultSessionRoots: string[];
}

const BUILT_IN_AGENTS: AgentDefinition[] = [
  {
    id: "claude_code",
    displayName: "Claude Code",
    cliAlias: "claude",
    aliases: ["claude", "claude_code"],
    displayPrefix: "[Claude]",
    defaultSessionRoots: ["~/.claude/projects"],
  },
  {
    id: "codex",
    displayName: "Codex",
    cliAlias: "codex",
    aliases: ["codex"],
    displayPrefix: "[Codex]",
    defaultSessionRoots: ["~/.codex/sessions"],
  },
  {
    id: "gemini_cli",
    displayName: "Gemini CLI",
    cliAlias: "gemini",
    aliases: ["gemini", "gemini_cli"],
    displayPrefix: "[Gemini]",
    defaultSessionRoots: ["~/.gemini"],
  },
  {
    id: "opencode",
    displayName: "opencode",
    cliAlias: "opencode",
    aliases: ["opencode"],
    displayPrefix: "[opencode]",
    defaultSessionRoots: ["~/.local/share/opencode", "~/.opencode"],
  },
  {
    id: "cursor",
    displayName: "Cursor",
    cliAlias: "cursor",
    aliases: ["cursor"],
    displayPrefix: "[Cursor]",
    defaultSessionRoots: ["~/.cursor", "~/.config/Cursor"],
  },
  {
    id: "aider",
    displayName: "Aider",
    cliAlias: "aider",
    aliases: ["aider"],
    displayPrefix: "[Aider]",
    defaultSessionRoots: ["~/.aider"],
  },
];

export function builtInAgentDefinitions(): AgentDefinition[] {
  return BUILT_IN_AGENTS.map((agent) => ({
    ...agent,
    aliases: [...agent.aliases],
    defaultSessionRoots: [...agent.defaultSessionRoots],
  }));
}

export function resolveAgentAlias(value: string): AgentDefinition {
  const normalized = value.trim().toLowerCase();
  const agent = BUILT_IN_AGENTS.find((candidate) => candidate.aliases.includes(normalized));
  if (!agent) {
    throw new Error(`Unknown agent: ${value}`);
  }
  return {
    ...agent,
    aliases: [...agent.aliases],
    defaultSessionRoots: [...agent.defaultSessionRoots],
  };
}

export function agentDefinitionForId(agentId: AgentId): AgentDefinition {
  const agent = BUILT_IN_AGENTS.find((candidate) => candidate.id === agentId);
  if (!agent) {
    throw new Error(`Unknown agent: ${agentId}`);
  }
  return {
    ...agent,
    aliases: [...agent.aliases],
    defaultSessionRoots: [...agent.defaultSessionRoots],
  };
}

export function cliAgentAlias(agentId: AgentId): string {
  return agentDefinitionForId(agentId).cliAlias;
}

export function displayPrefix(agentId: AgentId): string {
  return agentDefinitionForId(agentId).displayPrefix;
}

