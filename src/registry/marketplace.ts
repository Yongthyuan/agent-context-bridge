import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { defaultMappings } from "../registry.ts";
import { PROTOCOL_VERSION } from "../protocol/schema.ts";
import type { AgentId, CapabilityMapping, CanonicalOp, TargetAgentId } from "../types.ts";

export interface RegistryPack {
  schema_version: "1.0";
  id: string;
  display_name: string;
  description?: string;
  registry_version?: typeof PROTOCOL_VERSION;
  compatible_protocols?: string[];
  mappings: CapabilityMapping[];
}

export interface RegistryValidationResult {
  valid: boolean;
  errors: string[];
}

export interface RegistryInstallResult {
  pack: RegistryPack;
  path: string;
}

export interface RegistryNegotiationInput {
  packs: RegistryPack[];
  sourceAgent: AgentId;
  targetAgent: TargetAgentId;
}

export interface RegistryNegotiationReport {
  protocol_version: typeof PROTOCOL_VERSION;
  source_agent: AgentId;
  target_agent: TargetAgentId;
  compatible_packs: Array<{
    id: string;
    registry_version: string;
    compatible_protocols: string[];
  }>;
  mappings: CapabilityMapping[];
  gaps: string[];
}

const AGENT_IDS: AgentId[] = ["claude_code", "codex", "gemini_cli", "opencode", "cursor", "aider"];
const TARGET_IDS: TargetAgentId[] = [...AGENT_IDS, "markdown"];
const CANONICAL_OPS: CanonicalOp[] = [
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

export function listBuiltInRegistryPacks(): RegistryPack[] {
  return [
    {
      schema_version: "1.0",
      id: "core",
      display_name: "Core Claude/Codex mappings",
      description: "Default Claude Code and Codex bridge mappings.",
      mappings: defaultMappings(),
    },
    pack("gemini-cli", "Gemini CLI mappings", "gemini_cli", "Gemini CLI", "run_shell_command"),
    pack("opencode", "opencode mappings", "opencode", "opencode", "shell"),
    pack("cursor", "Cursor mappings", "cursor", "Cursor", "terminal"),
    pack("aider", "Aider mappings", "aider", "Aider", "shell"),
    protocolCorePack(),
  ];
}

export function validateRegistryPack(value: unknown): RegistryValidationResult {
  const errors: string[] = [];
  const packRecord = asRecord(value);

  if (!packRecord) {
    return { valid: false, errors: ["pack must be an object"] };
  }

  if (packRecord.schema_version !== "1.0") errors.push("schema_version must be 1.0");
  if (typeof packRecord.id !== "string" || !packRecord.id) errors.push("id must be a non-empty string");
  if (typeof packRecord.display_name !== "string" || !packRecord.display_name) errors.push("display_name must be a non-empty string");
  if (!Array.isArray(packRecord.mappings)) {
    errors.push("mappings must be an array");
    return { valid: false, errors };
  }

  if (packRecord.registry_version !== undefined && packRecord.registry_version !== PROTOCOL_VERSION) {
    errors.push("registry_version must be 1.0");
  }
  if (
    packRecord.compatible_protocols !== undefined &&
    (!Array.isArray(packRecord.compatible_protocols) || !packRecord.compatible_protocols.every((entry) => typeof entry === "string" && entry.length > 0))
  ) {
    errors.push("compatible_protocols must be a non-empty string array");
  }

  const seen = new Set<string>();
  for (const [index, mappingValue] of packRecord.mappings.entries()) {
    const mapping = asRecord(mappingValue);
    if (!mapping) {
      errors.push(`mappings[${index}] must be an object`);
      continue;
    }

    validateMapping(mapping, index, errors);
    const key = `${String(mapping.source_agent)}|${String(mapping.source_tool).toLowerCase()}|${String(mapping.target_agent)}`;
    if (seen.has(key)) {
      errors.push(`duplicate mapping for ${key}`);
    }
    seen.add(key);
  }

  return { valid: errors.length === 0, errors };
}

export async function installRegistryPack(projectRoot: string, packId: string): Promise<RegistryInstallResult> {
  const pack = registryPackById(packId);
  const validation = validateRegistryPack(pack);
  if (!validation.valid) {
    throw new Error(`Invalid registry pack ${packId}: ${validation.errors.join("; ")}`);
  }

  const dir = path.join(projectRoot, ".agent-bridge", "registry", "packs");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${pack.id}.json`);
  await writeFile(file, `${JSON.stringify(pack, null, 2)}\n`, "utf8");
  return { pack, path: file };
}

export async function listInstalledRegistryPacks(projectRoot: string): Promise<string[]> {
  const dir = path.join(projectRoot, ".agent-bridge", "registry", "packs");
  const entries = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return entries.filter((entry) => entry.endsWith(".json")).map((entry) => entry.replace(/\.json$/i, "")).sort();
}

export async function validateRegistryPackFile(file: string): Promise<RegistryValidationResult> {
  return validateRegistryPack(JSON.parse(await readFile(file, "utf8")) as unknown);
}

export function registryPackById(packId: string): RegistryPack {
  const pack = listBuiltInRegistryPacks().find((candidate) => candidate.id === packId);
  if (!pack) {
    throw new Error(`Unknown registry pack: ${packId}`);
  }
  return pack;
}

export function negotiateRegistryPacks(input: RegistryNegotiationInput): RegistryNegotiationReport {
  const compatiblePacks = input.packs.filter((pack) => (pack.compatible_protocols ?? [PROTOCOL_VERSION]).includes(PROTOCOL_VERSION));
  const fallbackPacks = input.packs.filter((pack) => !(pack.compatible_protocols ?? [PROTOCOL_VERSION]).includes(PROTOCOL_VERSION));
  const allUsablePacks = [...compatiblePacks, ...fallbackPacks];
  const mappings = allUsablePacks.flatMap((pack) =>
    pack.mappings.filter((mapping) => mapping.source_agent === input.sourceAgent && mapping.target_agent === input.targetAgent),
  );

  return {
    protocol_version: PROTOCOL_VERSION,
    source_agent: input.sourceAgent,
    target_agent: input.targetAgent,
    compatible_packs: compatiblePacks.map((pack) => ({
      id: pack.id,
      registry_version: pack.registry_version ?? PROTOCOL_VERSION,
      compatible_protocols: pack.compatible_protocols ?? [PROTOCOL_VERSION],
    })),
    mappings,
    gaps: mappings.length ? [] : [`No mappings from ${input.sourceAgent} to ${input.targetAgent}`],
  };
}

function validateMapping(mapping: Record<string, unknown>, index: number, errors: string[]): void {
  if (!AGENT_IDS.includes(mapping.source_agent as AgentId)) errors.push(`mappings[${index}].source_agent is invalid`);
  if (typeof mapping.source_tool !== "string" || !mapping.source_tool) errors.push(`mappings[${index}].source_tool must be a non-empty string`);
  if (!CANONICAL_OPS.includes(mapping.canonical_op as CanonicalOp)) errors.push(`mappings[${index}].canonical_op is invalid`);
  if (!TARGET_IDS.includes(mapping.target_agent as TargetAgentId)) errors.push(`mappings[${index}].target_agent is invalid`);
  if (!["exact", "semantic", "narrative", "unknown"].includes(String(mapping.equivalence))) errors.push(`mappings[${index}].equivalence is invalid`);
  if (!["full", "partial", "no"].includes(String(mapping.replayable))) errors.push(`mappings[${index}].replayable is invalid`);
  if (!["low", "medium", "high"].includes(String(mapping.risk))) errors.push(`mappings[${index}].risk is invalid`);
  if (typeof mapping.explanation !== "string" || !mapping.explanation) errors.push(`mappings[${index}].explanation must be a non-empty string`);
}

function pack(id: string, displayName: string, targetAgent: AgentId, targetDisplayName: string, shellEquivalent: string): RegistryPack {
  return {
    schema_version: "1.0",
    id,
    display_name: displayName,
    registry_version: PROTOCOL_VERSION,
    compatible_protocols: [PROTOCOL_VERSION],
    description: `Mappings between Claude/Codex and ${targetDisplayName}.`,
    mappings: [
      mapping("claude_code", "Bash", "shell.exec", targetAgent, shellEquivalent, "semantic", "partial", "low", `Claude Bash maps to ${targetDisplayName} shell execution.`),
      mapping("claude_code", "Read", "file.read", targetAgent, "read file", "semantic", "partial", "low", `Claude Read maps to ${targetDisplayName} file inspection.`),
      mapping("claude_code", "Edit", "file.modify", targetAgent, "edit file", "semantic", "partial", "medium", `Claude Edit maps to ${targetDisplayName} file modification.`),
      mapping("codex", "apply_patch", "file.modify", targetAgent, "edit file", "semantic", "partial", "medium", `Codex apply_patch maps to ${targetDisplayName} file modification.`),
      mapping(targetAgent, shellEquivalent, "shell.exec", "codex", "shell/exec", "semantic", "partial", "low", `${targetDisplayName} shell execution maps to Codex shell execution.`),
    ],
  };
}

function protocolCorePack(): RegistryPack {
  return {
    schema_version: "1.0",
    id: "protocol-core",
    display_name: "Protocol compatibility mappings",
    registry_version: PROTOCOL_VERSION,
    compatible_protocols: [PROTOCOL_VERSION],
    description: "Protocol-level compatibility mappings used for negotiation reports.",
    mappings: [
      ...defaultMappings(),
      mapping("codex", "mcp.call", "mcp.call", "claude_code", "MCP call", "unknown", "partial", "medium", "Codex MCP calls require target MCP availability in Claude Code."),
      mapping("claude_code", "MCP call", "mcp.call", "gemini_cli", "MCP call", "unknown", "partial", "medium", "Claude MCP calls require target MCP availability in Gemini CLI."),
      mapping("gemini_cli", "run_shell_command", "shell.exec", "codex", "shell/exec", "semantic", "partial", "low", "Gemini shell commands map to Codex shell execution."),
      mapping("opencode", "shell", "shell.exec", "codex", "shell/exec", "semantic", "partial", "low", "opencode shell commands map to Codex shell execution."),
      mapping("cursor", "terminal", "shell.exec", "codex", "shell/exec", "semantic", "partial", "low", "Cursor terminal commands map to Codex shell execution."),
      mapping("aider", "shell", "shell.exec", "codex", "shell/exec", "semantic", "partial", "low", "Aider shell commands map to Codex shell execution."),
    ],
  };
}

function mapping(
  sourceAgent: AgentId,
  sourceTool: string,
  canonicalOp: CanonicalOp,
  targetAgent: TargetAgentId,
  targetEquivalent: string,
  equivalence: CapabilityMapping["equivalence"],
  replayable: CapabilityMapping["replayable"],
  risk: CapabilityMapping["risk"],
  explanation: string,
): CapabilityMapping {
  return {
    source_agent: sourceAgent,
    source_tool: sourceTool,
    canonical_op: canonicalOp,
    target_agent: targetAgent,
    target_equivalent: targetEquivalent,
    equivalence,
    replayable,
    risk,
    explanation,
  };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}
