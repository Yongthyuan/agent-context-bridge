import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { AgentId, CapabilityMapping, CanonicalOp } from "./types.ts";

export interface RegistryReport {
  mapped: CapabilityMapping[];
  unmapped: CapabilityMapping[];
}

export interface CapabilityRegistry {
  findMapping(sourceAgent: AgentId, sourceTool: string, targetAgent: AgentId): CapabilityMapping | undefined;
  reportForTools(sourceAgent: AgentId, targetAgent: AgentId, sourceTools: string[]): RegistryReport;
}

export function createDefaultRegistry(): CapabilityRegistry {
  const mappings = defaultMappings();
  return createRegistryFromMappings(mappings);
}

export async function loadRegistry(projectRoot: string): Promise<CapabilityRegistry> {
  const registryDir = path.join(projectRoot, ".agent-bridge", "registry");
  const files = await registryFiles(registryDir);
  const mappings: CapabilityMapping[] = [];

  for (const file of files) {
    const parsed = JSON.parse(await readFile(file, "utf8")) as { mappings?: CapabilityMapping[] };
    mappings.push(...(parsed.mappings ?? []));
  }

  return createRegistryFromMappings(mappings.length ? mappings : defaultMappings());
}

async function registryFiles(registryDir: string): Promise<string[]> {
  const topLevel = await readdir(registryDir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const packDir = path.join(registryDir, "packs");
  const packs = await readdir(packDir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  return [
    ...topLevel.filter((entry) => entry.endsWith(".json")).map((entry) => path.join(registryDir, entry)),
    ...packs.filter((entry) => entry.endsWith(".json")).map((entry) => path.join(packDir, entry)),
  ].sort();
}

export function createRegistryFromMappings(mappings: CapabilityMapping[]): CapabilityRegistry {
  return {
    findMapping(sourceAgent, sourceTool, targetAgent) {
      return mappings.find(
        (mapping) =>
          mapping.source_agent === sourceAgent &&
          mapping.source_tool.toLowerCase() === sourceTool.toLowerCase() &&
          mapping.target_agent === targetAgent,
      );
    },

    reportForTools(sourceAgent, targetAgent, sourceTools) {
      const mapped: CapabilityMapping[] = [];
      const unmapped: CapabilityMapping[] = [];

      for (const sourceTool of [...new Set(sourceTools)]) {
        const mapping = this.findMapping(sourceAgent, sourceTool, targetAgent);
        if (mapping) {
          mapped.push(mapping);
        } else {
          unmapped.push(createUnknownMapping(sourceAgent, sourceTool, targetAgent));
        }
      }

      return { mapped, unmapped };
    },
  };
}

function createUnknownMapping(sourceAgent: AgentId, sourceTool: string, targetAgent: AgentId): CapabilityMapping {
  return {
    source_agent: sourceAgent,
    source_tool: sourceTool,
    target_agent: targetAgent,
    canonical_op: "assistant.message",
    equivalence: "unknown",
    replayable: "no",
    risk: "medium",
    explanation: "No registry mapping exists; preserve as narrative evidence with raw refs.",
  };
}

export function defaultMappings(): CapabilityMapping[] {
  return [
    mapping("claude_code", "Bash", "shell.exec", "codex", "shell/exec", "exact", "full", "low", "Claude Bash maps directly to Codex shell execution."),
    mapping("claude_code", "Read", "file.read", "codex", "file/shell read", "semantic", "partial", "low", "Claude Read maps to Codex file inspection through shell or filesystem reads."),
    mapping("claude_code", "Grep", "file.search", "codex", "rg", "semantic", "partial", "low", "Claude Grep maps to Codex search with rg."),
    mapping("claude_code", "Glob", "file.search", "codex", "rg --files", "semantic", "partial", "low", "Claude Glob maps to Codex file listing/search."),
    mapping("claude_code", "Edit", "file.modify", "codex", "apply_patch", "semantic", "partial", "medium", "Claude Edit maps to Codex apply_patch with patch review."),
    mapping("claude_code", "MultiEdit", "file.modify", "codex", "apply_patch", "semantic", "partial", "medium", "Claude MultiEdit maps to Codex apply_patch with multi-hunk review."),
    mapping("claude_code", "Write", "file.modify", "codex", "apply_patch", "semantic", "partial", "medium", "Claude Write maps to Codex apply_patch or file creation."),
    mapping("claude_code", "TodoWrite", "task.plan", "codex", "update_plan", "semantic", "partial", "low", "Claude TodoWrite maps to Codex plan updates."),
    mapping("claude_code", "Task", "agent.delegate", "codex", "narrative/subagent", "narrative", "no", "medium", "Claude Task is preserved as delegation narrative unless a matching subagent exists."),
    mapping("claude_code", "MCP call", "mcp.call", "codex", "MCP call", "unknown", "partial", "medium", "Claude MCP calls depend on target MCP availability."),
    mapping("codex", "shell", "shell.exec", "claude_code", "Bash", "exact", "full", "low", "Codex shell execution maps directly to Claude Bash."),
    mapping("codex", "exec_command", "shell.exec", "claude_code", "Bash", "exact", "full", "low", "Codex exec_command maps directly to Claude Bash."),
    mapping("codex", "apply_patch", "file.modify", "claude_code", "Edit/MultiEdit", "semantic", "partial", "medium", "Codex apply_patch maps to Claude Edit or MultiEdit."),
    mapping("codex", "update_plan", "task.plan", "claude_code", "TodoWrite", "semantic", "partial", "low", "Codex update_plan maps to Claude TodoWrite."),
  ];
}

function mapping(
  sourceAgent: AgentId,
  sourceTool: string,
  canonicalOp: CanonicalOp,
  targetAgent: AgentId,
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
