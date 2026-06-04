import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { adapterForAgent, availableAdapterAgentIds } from "./agents/adapterRegistry.ts";
import {
  agentDefinitionForId,
  builtInAgentDefinitions,
  cliAgentAlias as registryCliAgentAlias,
  displayPrefix as registryDisplayPrefix,
  resolveAgentAlias,
} from "./agents/agentRegistry.ts";
import type { AgentAdapter, DetectedSession } from "./adapters/types.ts";
import { loadBridgeConfig } from "./config.ts";
import { renderPacket, type BridgePacket } from "./packet.ts";
import { resolveProjectIdentity } from "./projectIdentity.ts";
import { getRawExcerpt } from "./raw.ts";
import { loadRegistry } from "./registry.ts";
import type { AgentId, ProjectIdentity, TargetAgentId } from "./types.ts";

export interface BridgeServiceContext {
  projectRoot: string;
  sessionRoots?: Partial<Record<AgentId, string[]>>;
}

export interface SessionWithAdapter {
  session: DetectedSession;
  adapter: AgentAdapter;
}

export interface HandoffResult {
  packet: BridgePacket;
  packetPath: string;
  markdown: string;
}

export function agentFromAlias(value: string): AgentId {
  return resolveAgentAlias(value).id;
}

export function cliAgentAlias(agent: AgentId): string {
  return registryCliAgentAlias(agent);
}

export function displayPrefix(agent: AgentId): string {
  return registryDisplayPrefix(agent);
}

export function listBuiltInAgents() {
  return builtInAgentDefinitions();
}

export async function createServiceContextFromEnv(cwd = process.cwd()): Promise<BridgeServiceContext> {
  const sessionRoots = compactSessionRoots({
    claude_code: splitEnvRoots(process.env.BRIDGE_CLAUDE_ROOTS),
    codex: splitEnvRoots(process.env.BRIDGE_CODEX_ROOTS),
  });
  return {
    projectRoot: process.env.BRIDGE_PROJECT_ROOT ?? cwd,
    sessionRoots: Object.keys(sessionRoots).length ? sessionRoots : undefined,
  };
}

export async function detectSessions(context: BridgeServiceContext, agent?: AgentId): Promise<DetectedSession[]> {
  const config = await loadBridgeConfig({ projectRoot: context.projectRoot, homeDir: os.homedir() });
  const project = await resolveProjectIdentity(context.projectRoot);
  const agents = agent ? [agent] : availableAdapterAgentIds();
  const detected: DetectedSession[] = [];

  for (const currentAgent of agents) {
    const adapter = adapterForAgent(currentAgent);
    if (!adapter) {
      continue;
    }
    const roots = context.sessionRoots
      ? context.sessionRoots[currentAgent] ?? []
      : config.session_roots[currentAgent] ?? agentDefinitionForId(currentAgent).defaultSessionRoots;
    detected.push(...(await adapter.detectSessions(project, { sessionRoots: roots })));
  }

  return detected.sort(compareSessions);
}

export async function findSession(context: BridgeServiceContext, selector: string): Promise<SessionWithAdapter> {
  const [agentAlias, sessionId] = selector.split(":");
  if (!agentAlias || !sessionId) {
    throw new Error(`Session selector must look like claude:<id> or codex:<id>: ${selector}`);
  }

  const sourceAgent = agentFromAlias(agentAlias);
  const adapter = adapterForAgent(sourceAgent);
  if (!adapter) {
    throw new Error(`No adapter is available for ${sourceAgent}`);
  }
  const sessions = await detectSessions(context, sourceAgent);
  const session = sessions.find((candidate) => candidate.id === sessionId);
  if (!session) {
    throw new Error(`Session not found: ${selector}`);
  }

  return { session, adapter };
}

export async function latestSession(context: BridgeServiceContext, agent: AgentId): Promise<SessionWithAdapter> {
  const adapter = adapterForAgent(agent);
  if (!adapter) {
    throw new Error(`No adapter is available for ${agent}`);
  }
  const sessions = await detectSessions(context, agent);
  if (!sessions[0]) {
    throw new Error(`No ${agent} sessions found`);
  }
  return { session: sessions[0], adapter };
}

export async function createHandoffPacket(
  context: BridgeServiceContext,
  sourceAgent: AgentId,
  targetAgent: AgentId,
  options: { latest?: boolean; sessionId?: string },
): Promise<HandoffResult> {
  const source = options.sessionId
    ? await findSession(context, `${cliAgentAlias(sourceAgent)}:${options.sessionId}`)
    : await latestSession(context, sourceAgent);
  const events = await source.adapter.parseSession(source.session);
  const registry = await loadRegistry(context.projectRoot);
  const packet = renderPacket({
    sourceAgent,
    targetAgent,
    session: source.session,
    events,
    registry,
  });
  const markdown = packetToMarkdown(packet);
  const packetPath = await writePacket(context.projectRoot, packet, markdown);
  return { packet, packetPath, markdown };
}

export async function rawExcerptForSelector(
  context: BridgeServiceContext,
  selector: string,
  options: { around?: string; tool?: string; sinceCompact?: boolean; maxChars?: number },
): Promise<string> {
  const source = await findSession(context, selector);
  return getRawExcerpt({
    agent: source.session.source_agent,
    sessionId: source.session.id,
    nativePath: source.session.native_path,
    around: options.around,
    tool: options.tool,
    sinceCompact: options.sinceCompact,
    maxChars: options.maxChars ?? 20_000,
  });
}

export function packetToMarkdown(packet: BridgePacket): string {
  return [
    `# Agent Context Bridge Packet`,
    "",
    `Source: ${packet.source_agent}`,
    `Target: ${packet.target_agent}`,
    `Session: ${packet.original_session.id} (${packet.original_session.title})`,
    `Confidence: ${packet.confidence_score}`,
    "",
    "## Summary",
    packet.session_summary,
    "",
    "## Timeline",
    ...packet.timeline_summary.map((line) => `- ${line}`),
    "",
    "## Tool Mappings",
    ...packet.tool_mapping_summary.map((mapping) => `- ${mapping.source_tool} -> ${mapping.target_equivalent ?? "unknown"} (${mapping.equivalence}, replay: ${mapping.replayable})`),
    "",
    "## Files",
    ...(packet.files_touched.length ? packet.files_touched.map((file) => `- ${file}`) : ["- none detected"]),
    "",
    "## Commands",
    ...(packet.commands.length ? packet.commands.map((command) => `- ${command}`) : ["- none detected"]),
    "",
    "## Unresolved Tasks",
    ...(packet.unresolved_tasks.length ? packet.unresolved_tasks.map((task) => `- ${task}`) : ["- none detected"]),
    "",
    "## Compact/Loss Report",
    `- Compacted: ${packet.compact_loss_report.compacted}`,
    `- ${packet.compact_loss_report.explanation}`,
    "",
    "## Unmapped Tools",
    ...(packet.unmapped_tools.length ? packet.unmapped_tools.map((tool) => `- ${tool.source_tool}: ${tool.explanation}`) : ["- none"]),
    "",
    "## Raw evidence refs",
    ...packet.raw_evidence_refs.map((ref) => `- ${ref.agent}:${ref.session_id}:${ref.path}:${ref.line_start ?? "?"}`),
    "",
    "## Continuation Prompt",
    packet.continuation_prompt,
    "",
  ].join("\n");
}

async function writePacket(projectRoot: string, packet: BridgePacket, markdown: string): Promise<string> {
  const dir = path.join(projectRoot, ".agent-bridge", "packets");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${packet.original_session.id}-to-${targetAlias(packet.target_agent)}.md`);
  await writeFile(file, markdown, "utf8");
  return file;
}

function targetAlias(target: TargetAgentId): string {
  return target === "markdown" ? "markdown" : cliAgentAlias(target);
}

function compareSessions(a: DetectedSession, b: DetectedSession): number {
  const matchRank = (session: DetectedSession) => (session.project_match === "exact" ? 0 : session.project_match === "probable" ? 1 : 2);
  return matchRank(a) - matchRank(b) || (b.last_active_at ?? "").localeCompare(a.last_active_at ?? "") || b.confidence - a.confidence;
}

function splitEnvRoots(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  return value
    .split(path.delimiter)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function compactSessionRoots(roots: Partial<Record<AgentId, string[] | undefined>>): Partial<Record<AgentId, string[]>> {
  const compacted: Partial<Record<AgentId, string[]>> = {};
  for (const [agentId, entries] of Object.entries(roots)) {
    if (entries && entries.length) {
      compacted[agentId as AgentId] = entries;
    }
  }
  return compacted;
}

export async function projectIdentityForContext(context: BridgeServiceContext): Promise<ProjectIdentity> {
  return resolveProjectIdentity(context.projectRoot);
}
