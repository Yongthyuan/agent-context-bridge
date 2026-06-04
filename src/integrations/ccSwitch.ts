import {
  agentFromAlias,
  cliAgentAlias,
  createHandoffPacket,
  detectSessions,
  type BridgeServiceContext,
} from "../service.ts";
import type { AgentId } from "../types.ts";

export type CcSwitchProviderId = "claude" | "codex" | "gemini" | "opencode" | "cursor" | "aider";

export interface CcSwitchManifestOptions {
  projectRoot?: string;
  command?: string;
}

export interface CcSwitchManifest {
  schema_version: "1.0";
  integration_id: "agent-context-bridge";
  display_name: "Agent Context Bridge";
  description: string;
  project_root?: string;
  cc_switch_capabilities: Array<"session.index" | "session.handoff" | "mcp.install_manifest" | "local_only">;
  compatible_providers: CcSwitchProviderId[];
  mcp_server: {
    name: "agent-context-bridge";
    command: string;
    args: string[];
    env: Record<string, string>;
  };
  tools: Array<{
    name: string;
    purpose: string;
  }>;
  security: {
    local_only: boolean;
    reads_native_sessions: boolean;
    writes_cc_switch_db: boolean;
    writes_project_bridge_state: boolean;
  };
}

export interface CcSwitchSessionIndex {
  schema_version: "1.0";
  integration_id: "agent-context-bridge";
  generated_at: string;
  sessions: CcSwitchSessionMeta[];
}

export interface CcSwitchSessionMeta {
  providerId: CcSwitchProviderId;
  sessionId: string;
  bridgeSelector: string;
  title: string;
  summary: string;
  projectDir: string | null;
  createdAt?: number;
  lastActiveAt?: number;
  lastActiveAtIso?: string;
  sourcePath: string;
  resumeCommand: string | null;
  handoffCommand: string;
  handoffTarget: CcSwitchProviderId;
}

export interface CcSwitchSessionIndexOptions {
  target?: string;
}

export interface CcSwitchHandoffInput extends BridgeServiceContext {
  session: string;
  target: string;
}

export function buildCcSwitchManifest(options: CcSwitchManifestOptions = {}): CcSwitchManifest {
  return {
    schema_version: "1.0",
    integration_id: "agent-context-bridge",
    display_name: "Agent Context Bridge",
    description:
      "Local context-continuity MCP integration for turning CC Switch sessions into evidence-linked cross-agent handoff packets.",
    project_root: options.projectRoot,
    cc_switch_capabilities: [
      "session.index",
      "session.handoff",
      "mcp.install_manifest",
      "local_only",
    ],
    compatible_providers: ["claude", "codex", "gemini", "opencode", "cursor", "aider"],
    mcp_server: {
      name: "agent-context-bridge",
      command: options.command ?? "bridge-mcp",
      args: [],
      env: options.projectRoot ? { BRIDGE_PROJECT_ROOT: options.projectRoot } : {},
    },
    tools: [
      {
        name: "bridge_cc_switch_manifest",
        purpose: "Return this install manifest for CC Switch MCP discovery.",
      },
      {
        name: "bridge_cc_switch_sessions",
        purpose: "Return CC Switch-style session metadata from local bridge adapters.",
      },
      {
        name: "bridge_cc_switch_handoff",
        purpose: "Create a target-agent continuation packet for a selected CC Switch session.",
      },
    ],
    security: {
      local_only: true,
      reads_native_sessions: true,
      writes_cc_switch_db: false,
      writes_project_bridge_state: true,
    },
  };
}

export async function createCcSwitchSessionIndex(
  context: BridgeServiceContext,
  options: CcSwitchSessionIndexOptions = {},
): Promise<CcSwitchSessionIndex> {
  const targetAgent = agentFromAlias(options.target ?? "codex");
  const sessions = await detectSessions(context);

  return {
    schema_version: "1.0",
    integration_id: "agent-context-bridge",
    generated_at: new Date().toISOString(),
    sessions: sessions.map((session) => {
      const bridgeSelector = `${cliAgentAlias(session.source_agent)}:${session.id}`;
      const lastActiveAt = epochMillis(session.last_active_at);
      return {
        providerId: providerIdForAgent(session.source_agent),
        sessionId: session.id,
        bridgeSelector,
        title: session.title,
        summary: session.title,
        projectDir: session.project_match === "unknown" ? null : context.projectRoot,
        lastActiveAt,
        lastActiveAtIso: session.last_active_at,
        sourcePath: session.native_path,
        resumeCommand: resumeCommandForSession(session.source_agent, session.id),
        handoffCommand: `bridge cc-switch handoff --session ${bridgeSelector} --target ${cliAgentAlias(targetAgent)}`,
        handoffTarget: providerIdForAgent(targetAgent),
      };
    }),
  };
}

export async function createCcSwitchHandoff(input: CcSwitchHandoffInput) {
  const source = agentFromAlias(input.session.split(":")[0] ?? "");
  const target = agentFromAlias(input.target);
  const sessionId = input.session.split(":")[1];
  if (!sessionId) {
    throw new Error(`Session selector must look like claude:<id> or codex:<id>: ${input.session}`);
  }

  const result = await createHandoffPacket(input, source, target, { sessionId });
  return {
    packet_path: result.packetPath,
    source_session: input.session,
    target: cliAgentAlias(target),
    session_summary: result.packet.session_summary,
    continuation_prompt: result.packet.continuation_prompt,
    raw_evidence_refs: result.packet.raw_evidence_refs,
  };
}

function providerIdForAgent(agent: AgentId): CcSwitchProviderId {
  switch (agent) {
    case "claude_code":
      return "claude";
    case "gemini_cli":
      return "gemini";
    case "codex":
    case "opencode":
    case "cursor":
    case "aider":
      return agent;
  }
}

function resumeCommandForSession(agent: AgentId, sessionId: string): string | null {
  switch (agent) {
    case "claude_code":
      return `claude --resume ${shellToken(sessionId)}`;
    case "codex":
      return `codex resume ${shellToken(sessionId)}`;
    default:
      return null;
  }
}

function epochMillis(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const millis = Date.parse(value);
  return Number.isNaN(millis) ? undefined : millis;
}

function shellToken(value: string): string {
  return /^[A-Za-z0-9._:-]+$/.test(value) ? value : JSON.stringify(value);
}
