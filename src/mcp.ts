import { builtInAgentDefinitions } from "./agents/agentRegistry.ts";
import { getCollabStatus } from "./collab/session.ts";
import { loadBridgeConfig } from "./config.ts";
import { loadNormalizedEvents } from "./events/eventRepository.ts";
import { searchEvents } from "./events/search.ts";
import { buildTimeline } from "./events/timeline.ts";
import { exportProjectMemory, type ProjectMemoryFormat } from "./export/projectMemory.ts";
import { getHookStatus, planHookInstall } from "./hooks/manager.ts";
import {
  buildCcSwitchManifest,
  createCcSwitchHandoff,
  createCcSwitchSessionIndex,
} from "./integrations/ccSwitch.ts";
import { appendLedgerEvent, type Phase } from "./ledger.ts";
import { evaluatePolicy } from "./policy/engine.ts";
import { negotiateAgents } from "./protocol/negotiation.ts";
import { buildProtocolDescriptor } from "./protocol/schema.ts";
import { remoteStatus } from "./remote/sync.ts";
import {
  listBuiltInRegistryPacks,
  negotiateRegistryPacks,
  registryPackById,
  validateRegistryPack,
} from "./registry/marketplace.ts";
import { createDefaultRegistry } from "./registry.ts";
import { getSyncStatus } from "./sync.ts";
import { auditTeamLedger } from "./team/ledger.ts";
import {
  agentFromAlias,
  cliAgentAlias,
  createHandoffPacket,
  detectSessions,
  rawExcerptForSelector,
  type BridgeServiceContext,
} from "./service.ts";
import type { AgentId, CanonicalOp, PolicyAction } from "./types.ts";

export interface McpContext extends BridgeServiceContext {}

export async function bridge_list_sessions(context: McpContext) {
  const sessions = await detectSessions(context);
  return {
    sessions: sessions.map((session) => ({
      id: `${cliAgentAlias(session.source_agent)}:${session.id}`,
      title: session.title,
      source_agent: session.source_agent,
      project_match: session.project_match,
      confidence: session.confidence,
      last_active_at: session.last_active_at,
    })),
  };
}

export async function bridge_list_agents(_context: McpContext) {
  return {
    agents: builtInAgentDefinitions(),
  };
}

export async function bridge_cc_switch_manifest(context: McpContext) {
  return buildCcSwitchManifest({ projectRoot: context.projectRoot });
}

export async function bridge_cc_switch_sessions(input: McpContext & { target?: string }) {
  return createCcSwitchSessionIndex(input, { target: input.target });
}

export async function bridge_cc_switch_handoff(input: McpContext & { session: string; target: string }) {
  return createCcSwitchHandoff(input);
}

export async function bridge_get_timeline(
  input: McpContext & { agent?: string; sessionId?: string; op?: CanonicalOp; limit?: number },
) {
  const agent = input.agent ? agentFromAlias(input.agent) : undefined;
  const events = await loadNormalizedEvents(input, { agent, sessionId: input.sessionId });
  return {
    timeline: buildTimeline(events, {
      agent,
      sessionId: input.sessionId,
      op: input.op,
      limit: input.limit,
    }),
  };
}

export async function bridge_search_events(
  input: McpContext & { query?: string; q?: string; agent?: string; op?: CanonicalOp; tool?: string; limit?: number },
) {
  const agent = input.agent ? agentFromAlias(input.agent) : undefined;
  const events = await loadNormalizedEvents(input, { agent });
  return {
    results: searchEvents(events, {
      query: input.query ?? input.q ?? "",
      agent,
      op: input.op,
      tool: input.tool,
      limit: input.limit,
    }),
  };
}

export async function bridge_list_registry_packs(_context: McpContext) {
  return {
    packs: listBuiltInRegistryPacks(),
  };
}

export async function bridge_get_protocol_descriptor(_context: McpContext) {
  return buildProtocolDescriptor();
}

export async function bridge_negotiate_protocol(input: McpContext & { from: string; to: string }) {
  return negotiateAgents({
    sourceAgent: agentFromAlias(input.from),
    targetAgent: agentFromAlias(input.to),
    registry: createDefaultRegistry(),
  });
}

export async function bridge_negotiate_registry(input: McpContext & { from: string; to: string }) {
  return negotiateRegistryPacks({
    packs: listBuiltInRegistryPacks(),
    sourceAgent: agentFromAlias(input.from),
    targetAgent: agentFromAlias(input.to),
  });
}

export async function bridge_check_policy(input: McpContext & { action: PolicyAction; agent: string; rawChars?: number }) {
  const config = await loadBridgeConfig({ projectRoot: input.projectRoot });
  return evaluatePolicy(config.policy, {
    action: input.action,
    agent: agentFromAlias(input.agent),
    rawChars: input.rawChars,
  });
}

export async function bridge_get_team_audit(input: McpContext) {
  return auditTeamLedger(input.projectRoot);
}

export async function bridge_get_remote_status(input: McpContext) {
  const config = await loadBridgeConfig({ projectRoot: input.projectRoot });
  return remoteStatus(input.projectRoot, config.policy);
}

export async function bridge_get_collab_status(input: McpContext) {
  return getCollabStatus(input.projectRoot);
}

export async function bridge_validate_registry_pack(input: McpContext & { pack: string }) {
  return validateRegistryPack(registryPackById(input.pack));
}

export async function bridge_get_hook_status(input: McpContext & { agent?: string }) {
  return getHookStatus(input.projectRoot, input.agent ? agentFromAlias(input.agent) : undefined);
}

export async function bridge_plan_hook_install(input: McpContext & { agent: string }) {
  return planHookInstall(input.projectRoot, agentFromAlias(input.agent));
}

export async function bridge_export_project_memory(input: McpContext & { format?: ProjectMemoryFormat; output?: string }) {
  return exportProjectMemory(input, {
    format: input.format ?? "markdown",
    output: input.output,
  });
}

export async function bridge_open_session(input: McpContext & { session: string; target: string }) {
  const source = agentFromAlias(input.session.split(":")[0]);
  const target = agentFromAlias(input.target);
  const result = await createHandoffPacket(input, source, target, { sessionId: input.session.split(":")[1] });
  return {
    packet_path: result.packetPath,
    continuation_prompt: result.packet.continuation_prompt,
    raw_evidence_refs: result.packet.raw_evidence_refs,
  };
}

export async function bridge_get_handoff_packet(
  input: McpContext & { from: string; to: string; latest?: boolean; sessionId?: string },
) {
  const result = await createHandoffPacket(input, agentFromAlias(input.from), agentFromAlias(input.to), {
    latest: input.latest,
    sessionId: input.sessionId,
  });
  return {
    packet_path: result.packetPath,
    session_summary: result.packet.session_summary,
    continuation_prompt: result.packet.continuation_prompt,
    unmapped_tools: result.packet.unmapped_tools,
    raw_evidence_refs: result.packet.raw_evidence_refs,
  };
}

export async function bridge_get_raw_excerpt(
  input: McpContext & { session: string; around?: string; tool?: string; sinceCompact?: boolean; maxChars?: number },
) {
  return {
    markdown: await rawExcerptForSelector(input, input.session, {
      around: input.around,
      tool: input.tool,
      sinceCompact: input.sinceCompact,
      maxChars: input.maxChars,
    }),
  };
}

export async function bridge_get_sync_status(context: McpContext) {
  return getSyncStatus(context.projectRoot);
}

export async function bridge_append_ledger_event(
  input: McpContext & {
    agent: AgentId;
    phase: Phase;
    summary: string;
    files?: string[];
    commands?: string[];
    result?: "passed" | "failed" | "blocked" | "info";
    next_actions?: string[];
    raw_ref?: string;
  },
) {
  return appendLedgerEvent(input.projectRoot, {
    agent: input.agent,
    phase: input.phase,
    summary: input.summary,
    files: input.files ?? [],
    commands: input.commands ?? [],
    result: input.result ?? "info",
    next_actions: input.next_actions ?? [],
    raw_ref: input.raw_ref,
  });
}
