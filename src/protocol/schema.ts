import { builtInAgentDefinitions } from "../agents/agentRegistry.ts";
import type { AgentId, CanonicalOp } from "../types.ts";

export const PROTOCOL_VERSION = "1.0" as const;

export const BRIDGE_CAPABILITIES = [
  "protocol.descriptor",
  "registry.version_negotiation",
  "policy.local_engine",
  "team.hash_chained_ledger",
  "remote.encrypted_bundle",
  "collab.multi_agent_session",
  "raw.evidence_refs",
  "handoff.target_renderer",
] as const;

export const CANONICAL_OPS: CanonicalOp[] = [
  "user.message",
  "assistant.message",
  "file.read",
  "file.search",
  "file.modify",
  "shell.exec",
  "task.plan",
  "agent.delegate",
  "mcp.call",
  "browser.operate",
  "context.compact",
  "session.start",
  "session.stop",
];

export interface ProtocolAgentDescriptor {
  id: AgentId;
  display_name: string;
  aliases: string[];
  session_roots: string[];
  adapter_abi: string[];
}

export interface ProtocolDescriptor {
  protocol_version: typeof PROTOCOL_VERSION;
  bridge: {
    name: "agent-context-bridge";
    schema_version: typeof PROTOCOL_VERSION;
    storage: "project-local";
    platform: "linux-wsl";
  };
  capabilities: string[];
  canonical_event_schema: {
    schema_version: "1.0";
    operations: CanonicalOp[];
  };
  agents: ProtocolAgentDescriptor[];
  registry: {
    supported_versions: string[];
    negotiation: "local-pack-intersection";
  };
  remote_sync: {
    transport: "local-directory";
    encryption: "aes-256-gcm";
    default_enabled: false;
  };
}

export function buildProtocolDescriptor(): ProtocolDescriptor {
  return {
    protocol_version: PROTOCOL_VERSION,
    bridge: {
      name: "agent-context-bridge",
      schema_version: PROTOCOL_VERSION,
      storage: "project-local",
      platform: "linux-wsl",
    },
    capabilities: [...BRIDGE_CAPABILITIES],
    canonical_event_schema: {
      schema_version: "1.0",
      operations: [...CANONICAL_OPS],
    },
    agents: builtInAgentDefinitions().map((agent) => ({
      id: agent.id,
      display_name: agent.displayName,
      aliases: [...agent.aliases],
      session_roots: [...agent.defaultSessionRoots],
      adapter_abi: ["detectSessions", "parseSession", "renderPacket", "installHooks", "createStub"],
    })),
    registry: {
      supported_versions: [PROTOCOL_VERSION],
      negotiation: "local-pack-intersection",
    },
    remote_sync: {
      transport: "local-directory",
      encryption: "aes-256-gcm",
      default_enabled: false,
    },
  };
}
