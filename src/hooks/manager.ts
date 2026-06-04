import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { builtInAgentDefinitions } from "../agents/agentRegistry.ts";
import type { AgentId } from "../types.ts";

export interface HookAgentStatus {
  agent: AgentId;
  installed: boolean;
  hook_coverage: "partial";
  fallback: "session_parser";
  native_mutation: false;
  manifest_path: string;
  explanation: string;
}

export interface HookStatus {
  hook_coverage: "partial";
  agents: HookAgentStatus[];
}

export interface HookPlan {
  agent: AgentId;
  requires_confirmation: true;
  native_mutation: false;
  planned_files: string[];
  actions: string[];
}

export interface HookInstallOptions {
  yes: boolean;
}

export interface HookInstallResult {
  agent: AgentId;
  installed: boolean;
  native_mutation: false;
  manifest_path: string;
}

export interface HookUninstallResult {
  agent: AgentId;
  removed: boolean;
  native_mutation: false;
  manifest_path: string;
}

export async function getHookStatus(projectRoot: string, agent?: AgentId): Promise<HookStatus> {
  const agents = builtInAgentDefinitions()
    .map((definition) => definition.id)
    .filter((agentId) => !agent || agentId === agent);
  const statuses: HookAgentStatus[] = [];

  for (const agentId of agents) {
    const manifestPath = hookManifestPath(projectRoot, agentId);
    const installed = await manifestExists(manifestPath);
    statuses.push({
      agent: agentId,
      installed,
      hook_coverage: "partial",
      fallback: "session_parser",
      native_mutation: false,
      manifest_path: manifestPath,
      explanation: installed
        ? "Project-local hook manifest is installed; native hook mutation is still disabled by default."
        : "No project-local hook manifest is installed; session parser fallback is active.",
    });
  }

  return {
    hook_coverage: "partial",
    agents: statuses,
  };
}

export async function planHookInstall(projectRoot: string, agent: AgentId): Promise<HookPlan> {
  return {
    agent,
    requires_confirmation: true,
    native_mutation: false,
    planned_files: [hookManifestPath(projectRoot, agent)],
    actions: [
      "create project-local .agent-bridge/hooks directory",
      `write project-local hook manifest for ${agent}`,
      "do not mutate native agent history or hook stores",
      "keep session parser fallback active",
    ],
  };
}

export async function installHook(projectRoot: string, agent: AgentId, options: HookInstallOptions): Promise<HookInstallResult> {
  if (!options.yes) {
    throw new Error("Hook install requires --yes because hook changes must be explicit.");
  }

  const manifestPath = hookManifestPath(projectRoot, agent);
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(
    manifestPath,
    `${JSON.stringify(
      {
        schema_version: "1.0",
        agent,
        installed_at: new Date().toISOString(),
        native_mutation: false,
        hook_coverage: "partial",
        fallback: "session_parser",
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  return {
    agent,
    installed: true,
    native_mutation: false,
    manifest_path: manifestPath,
  };
}

export async function uninstallHook(projectRoot: string, agent: AgentId, options: HookInstallOptions): Promise<HookUninstallResult> {
  if (!options.yes) {
    throw new Error("Hook uninstall requires --yes because hook changes must be explicit.");
  }

  const manifestPath = hookManifestPath(projectRoot, agent);
  await rm(manifestPath, { force: true });
  return {
    agent,
    removed: true,
    native_mutation: false,
    manifest_path: manifestPath,
  };
}

function hookManifestPath(projectRoot: string, agent: AgentId): string {
  return path.join(projectRoot, ".agent-bridge", "hooks", `${agent}.json`);
}

async function manifestExists(manifestPath: string): Promise<boolean> {
  try {
    await readFile(manifestPath, "utf8");
    return true;
  } catch {
    return false;
  }
}

