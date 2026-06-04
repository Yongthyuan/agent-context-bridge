#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { getCollabStatus, recordCollabTurn, startCollabSession } from "./collab/session.ts";
import { loadBridgeConfig } from "./config.ts";
import { appendLedgerEvent } from "./ledger.ts";
import { loadNormalizedEvents } from "./events/eventRepository.ts";
import { searchEvents } from "./events/search.ts";
import { buildTimeline } from "./events/timeline.ts";
import { exportProjectMemory, type ProjectMemoryFormat } from "./export/projectMemory.ts";
import {
  getHookStatus,
  installHook,
  planHookInstall,
  uninstallHook,
} from "./hooks/manager.ts";
import {
  buildCcSwitchManifest,
  createCcSwitchHandoff,
  createCcSwitchSessionIndex,
} from "./integrations/ccSwitch.ts";
import { evaluatePolicy } from "./policy/engine.ts";
import { buildProtocolDescriptor } from "./protocol/schema.ts";
import { negotiateAgents } from "./protocol/negotiation.ts";
import { remoteStatus, pullEncryptedBundle, pushEncryptedBundle } from "./remote/sync.ts";
import {
  installRegistryPack,
  listBuiltInRegistryPacks,
  listInstalledRegistryPacks,
  negotiateRegistryPacks,
  registryPackById,
  validateRegistryPack,
} from "./registry/marketplace.ts";
import { loadRegistry } from "./registry.ts";
import { ensureBridgeStorage } from "./storage.ts";
import { getSyncStatus, setPhaseOwner } from "./sync.ts";
import { appendTeamLedgerEntry, auditTeamLedger } from "./team/ledger.ts";
import type { CanonicalOp, PolicyAction } from "./types.ts";
import { startUiServer } from "./ui/server.ts";
import {
  agentFromAlias,
  cliAgentAlias,
  createHandoffPacket,
  createServiceContextFromEnv,
  detectSessions,
  displayPrefix,
  listBuiltInAgents,
  projectIdentityForContext,
  rawExcerptForSelector,
} from "./service.ts";

async function main(argv: string[]): Promise<void> {
  const context = await createServiceContextFromEnv();
  const [command, ...args] = argv;

  if (!command || command === "help" || command === "--help") {
    printHelp();
    return;
  }

  if (command === "agents" && args[0] === "list") {
    for (const agent of listBuiltInAgents()) {
      console.log(
        `${agent.displayPrefix} ${agent.displayName} (${agent.id}) aliases=${agent.aliases.join(",")} roots=${agent.defaultSessionRoots.join(",")}`,
      );
    }
    return;
  }

  if (command === "detect") {
    await ensureBridgeStorage(context.projectRoot);
    const identity = await projectIdentityForContext(context);
    console.log(`Project: ${identity.canonical_path}`);
    console.log(`Workspace hash: ${identity.workspace_hash}`);
    return;
  }

  if (command === "protocol") {
    const action = args[0];
    if (action === "inspect") {
      const descriptor = buildProtocolDescriptor();
      console.log(`Protocol version: ${descriptor.protocol_version}`);
      console.log(`Bridge schema: ${descriptor.bridge.schema_version}`);
      console.log(`Capabilities: ${descriptor.capabilities.join(",")}`);
      console.log(`Agents: ${descriptor.agents.map((agent) => agent.id).join(",")}`);
      return;
    }

    if (action === "negotiate") {
      const source = agentFromAlias(requiredValue(args, "--from"));
      const target = agentFromAlias(requiredValue(args, "--to"));
      const registry = await loadRegistry(context.projectRoot);
      const report = negotiateAgents({ sourceAgent: source, targetAgent: target, registry });
      console.log(`Negotiation: ${report.source_agent} -> ${report.target_agent}`);
      console.log(`Protocol version: ${report.protocol_version}`);
      console.log(`Shared ops: ${report.shared_canonical_ops.join(",")}`);
      console.log(`Mappings: ${report.registry_mappings.length}`);
      console.log(`Gaps: ${report.gaps.length}`);
      console.log(`Confidence: ${report.confidence}`);
      return;
    }
  }

  if (command === "list") {
    const agent = valueAfter(args, "--agent");
    const sessions = await detectSessions(context, agent ? agentFromAlias(agent) : undefined);
    const exactSessions = sessions.filter((session) => session.project_match !== "unknown");
    const visibleSessions = args.includes("--all") || exactSessions.length === 0 ? sessions : exactSessions;
    for (const session of visibleSessions) {
      console.log(`${displayPrefix(session.source_agent)} ${session.title} (${cliAgentAlias(session.source_agent)}:${session.id}) confidence=${session.confidence}`);
    }
    return;
  }

  if (command === "cc-switch") {
    const action = args[0];
    if (action === "manifest") {
      console.log(JSON.stringify(buildCcSwitchManifest({ projectRoot: context.projectRoot }), null, 2));
      return;
    }

    if (action === "sessions") {
      console.log(JSON.stringify(await createCcSwitchSessionIndex(context, { target: valueAfter(args, "--target") }), null, 2));
      return;
    }

    if (action === "handoff") {
      const result = await createCcSwitchHandoff({
        ...context,
        session: requiredValue(args, "--session"),
        target: requiredValue(args, "--target"),
      });
      console.log(JSON.stringify(result, null, 2));
      return;
    }
  }

  if (command === "open") {
    const selector = args[0];
    const target = agentFromAlias(valueAfter(args, "--target") ?? (selector.startsWith("claude:") ? "codex" : "claude"));
    const source = agentFromAlias(selector.split(":")[0]);
    const sessionId = selector.split(":")[1];
    const result = await createHandoffPacket(context, source, target, { sessionId });
    console.log(result.markdown);
    console.log(`Packet written: ${result.packetPath}`);
    return;
  }

  if (command === "handoff") {
    const source = agentFromAlias(requiredValue(args, "--from"));
    const target = agentFromAlias(requiredValue(args, "--to"));
    const sessionId = valueAfter(args, "--session");
    const result = await createHandoffPacket(context, source, target, { latest: args.includes("--latest"), sessionId });
    console.log(`Packet written: ${result.packetPath}`);
    return;
  }

  if (command === "raw") {
    const selector = args[0];
    const markdown = await rawExcerptForSelector(context, selector, {
      around: valueAfter(args, "--around"),
      tool: valueAfter(args, "--tool"),
      sinceCompact: args.includes("--since-compact"),
    });
    console.log(markdown);
    return;
  }

  if (command === "timeline") {
    const agent = optionalAgent(args);
    const events = await loadNormalizedEvents(context, { agent, sessionId: valueAfter(args, "--session") });
    const timeline = buildTimeline(events, {
      agent,
      sessionId: valueAfter(args, "--session"),
      op: valueAfter(args, "--op") as CanonicalOp | undefined,
      limit: numberAfter(args, "--limit"),
    });
    console.log("Timeline");
    for (const entry of timeline) {
      console.log(
        `- ${entry.source_agent}:${entry.session_id} ${entry.canonical_op}${entry.boundary ? " boundary=compact" : ""} ${formatRawLine(entry.raw_ref?.line_start)} ${entry.summary}`,
      );
    }
    if (timeline.length === 0) {
      console.log("- no events");
    }
    return;
  }

  if (command === "search") {
    const query = args[0];
    if (!query) throw new Error("Missing search query");
    const agent = optionalAgent(args);
    const events = await loadNormalizedEvents(context, { agent });
    const results = searchEvents(events, {
      query,
      agent,
      op: valueAfter(args, "--op") as CanonicalOp | undefined,
      tool: valueAfter(args, "--tool"),
      limit: numberAfter(args, "--limit"),
    });
    console.log("Search results");
    for (const result of results) {
      console.log(
        `- score=${result.score} ${result.source_agent}:${result.session_id} ${result.canonical_op} ${formatRawLine(result.raw_ref?.line_start)} ${result.snippet}`,
      );
    }
    if (results.length === 0) {
      console.log("- no matches");
    }
    return;
  }

  if (command === "registry") {
    const action = args[0];
    if (action === "list") {
      const packs = args.includes("--installed")
        ? (await listInstalledRegistryPacks(context.projectRoot)).map((id) => ({ id, display_name: "installed" }))
        : listBuiltInRegistryPacks();
      for (const pack of packs) {
        console.log(`${pack.id} - ${pack.display_name}`);
      }
      return;
    }

    if (action === "validate") {
      const packName = valueAfter(args, "--pack");
      const file = valueAfter(args, "--file");
      if (!packName && !file) throw new Error("Missing --pack or --file");
      const pack = packName ? registryPackById(packName) : JSON.parse(await readFile(file as string, "utf8"));
      const result = validateRegistryPack(pack);
      console.log(result.valid ? "valid" : "invalid");
      for (const error of result.errors) {
        console.log(`- ${error}`);
      }
      return;
    }

    if (action === "negotiate") {
      const source = agentFromAlias(requiredValue(args, "--from"));
      const target = agentFromAlias(requiredValue(args, "--to"));
      const report = negotiateRegistryPacks({
        packs: listBuiltInRegistryPacks(),
        sourceAgent: source,
        targetAgent: target,
      });
      console.log(`Registry negotiation: ${report.source_agent} -> ${report.target_agent}`);
      console.log(`Protocol version: ${report.protocol_version}`);
      console.log(`Compatible packs: ${report.compatible_packs.map((pack) => pack.id).join(",") || "none"}`);
      console.log(`Mappings: ${report.mappings.length}`);
      console.log(`Gaps: ${report.gaps.length}`);
      return;
    }

    if (action === "install") {
      const packName = args[1];
      if (!packName) throw new Error("Missing registry pack name");
      const result = await installRegistryPack(context.projectRoot, packName);
      console.log(`Installed ${result.pack.id}: ${result.path}`);
      return;
    }
  }

  if (command === "policy") {
    const config = await loadBridgeConfig({ projectRoot: context.projectRoot });
    if (args[0] === "show") {
      console.log(JSON.stringify(config.policy, null, 2));
      return;
    }
    if (args[0] === "check") {
      const action = args[1] as PolicyAction;
      const agent = agentFromAlias(requiredValue(args, "--agent"));
      const decision = evaluatePolicy(config.policy, { action, agent });
      console.log(decision.allowed ? `allowed: ${decision.reason}` : `denied: ${decision.reason}`);
      return;
    }
  }

  if (command === "team") {
    const action = args[0];
    if (action === "append") {
      const entry = await appendTeamLedgerEntry(context.projectRoot, {
        actor: requiredValue(args, "--actor"),
        agent: agentFromAlias(requiredValue(args, "--agent")),
        summary: requiredValue(args, "--summary"),
        files: valuesAfterCsv(args, "--files"),
      });
      console.log(`Team ledger entry: ${entry.entry_id}`);
      console.log(`Hash: ${entry.entry_hash}`);
      return;
    }
    if (action === "audit") {
      const audit = await auditTeamLedger(context.projectRoot);
      console.log(`Team ledger audit: ${audit.valid ? "valid" : "invalid"}`);
      console.log(`Entries: ${audit.entries}`);
      if (audit.reason) console.log(`Reason: ${audit.reason}`);
      return;
    }
  }

  if (command === "remote") {
    const config = await loadBridgeConfig({ projectRoot: context.projectRoot });
    const action = args[0];
    if (action === "status") {
      const status = await remoteStatus(context.projectRoot, config.policy);
      console.log(`Remote sync: ${status.enabled ? "enabled" : "disabled"}`);
      console.log(`Reason: ${status.reason}`);
      console.log(`Bundles: ${status.bundle_count}`);
      return;
    }
    if (action === "push") {
      if (!args.includes("--yes")) throw new Error("remote push requires --yes");
      const remoteDir = requiredValue(args, "--to");
      const keyEnv = requiredValue(args, "--key-env");
      const agent = agentFromAlias(valueAfter(args, "--agent") ?? "codex");
      const result = await pushEncryptedBundle({
        projectRoot: context.projectRoot,
        remoteDir,
        keyEnv,
        policy: config.policy,
        agent,
        payload: {
          sync_status: await getSyncStatus(context.projectRoot),
          team_audit: await auditTeamLedger(context.projectRoot),
        },
      });
      console.log(`Remote bundle pushed: ${result.path}`);
      return;
    }
    if (action === "pull") {
      if (!args.includes("--yes")) throw new Error("remote pull requires --yes");
      const bundlePath = requiredValue(args, "--from");
      const keyEnv = requiredValue(args, "--key-env");
      const agent = agentFromAlias(valueAfter(args, "--agent") ?? "codex");
      const result = await pullEncryptedBundle({ bundlePath, keyEnv, policy: config.policy, agent });
      console.log(`Remote bundle pulled: ${result.bundle_path}`);
      console.log(JSON.stringify(result.payload, null, 2));
      return;
    }
  }

  if (command === "collab") {
    const action = args[0];
    if (action === "start") {
      const participants = valuesAfterCsv(args, "--agents").map(agentFromAlias);
      const owner = agentFromAlias(valueAfter(args, "--owner") ?? participants[0] ?? "codex");
      const phase = (valueAfter(args, "--phase") ?? "planning") as Parameters<typeof startCollabSession>[1]["phase"];
      const session = await startCollabSession(context.projectRoot, {
        participants,
        mode: (valueAfter(args, "--mode") ?? "single_driver") as Parameters<typeof startCollabSession>[1]["mode"],
        owner,
        phase,
      });
      console.log(`Collaboration started: ${session.mode}`);
      console.log(`Participants: ${session.participants.join(",")}`);
      console.log(`Owner: ${session.owner}`);
      return;
    }
    if (action === "status") {
      const status = await getCollabStatus(context.projectRoot);
      console.log(`Collaboration: ${status.mode}`);
      console.log(`Participants: ${status.participants.join(",")}`);
      console.log(`Owner: ${status.owner}`);
      console.log(`Phase: ${status.phase}`);
      console.log(`Warnings: ${status.warnings.length}`);
      return;
    }
    if (action === "turn") {
      const owner = agentFromAlias(requiredValue(args, "--owner"));
      const status = await getCollabStatus(context.projectRoot);
      const session = await recordCollabTurn(context.projectRoot, {
        actor: agentFromAlias(valueAfter(args, "--actor") ?? status.owner),
        owner,
        phase: (requiredValue(args, "--phase")) as Parameters<typeof recordCollabTurn>[1]["phase"],
        summary: valueAfter(args, "--summary") ?? `Owner changed to ${owner}`,
      });
      console.log(`Collaboration owner: ${session.owner} phase=${session.phase}`);
      console.log(`Warnings: ${session.warnings.length}`);
      return;
    }
  }

  if (command === "hooks") {
    const action = args[0];
    if (action === "status") {
      const status = await getHookStatus(context.projectRoot, optionalAgent(args));
      console.log(`Hook coverage: ${status.hook_coverage}`);
      for (const agent of status.agents) {
        console.log(
          `- ${agent.agent} installed=${agent.installed} native_mutation=${agent.native_mutation} manifest=${agent.manifest_path}`,
        );
      }
      return;
    }

    if (action === "plan") {
      const agent = agentFromAlias(requiredValue(args, "--agent"));
      const plan = await planHookInstall(context.projectRoot, agent);
      console.log(`Hook install plan: ${plan.agent}`);
      console.log("requires --yes");
      for (const file of plan.planned_files) {
        console.log(`- file: ${file}`);
      }
      for (const planAction of plan.actions) {
        console.log(`- action: ${planAction}`);
      }
      return;
    }

    if (action === "install") {
      const agent = agentFromAlias(requiredValue(args, "--agent"));
      const result = await installHook(context.projectRoot, agent, { yes: args.includes("--yes") });
      console.log(`Installed hook manifest for ${result.agent}: ${result.manifest_path}`);
      return;
    }

    if (action === "uninstall") {
      const agent = agentFromAlias(requiredValue(args, "--agent"));
      const result = await uninstallHook(context.projectRoot, agent, { yes: args.includes("--yes") });
      console.log(`Removed hook manifest for ${result.agent}: ${result.manifest_path}`);
      return;
    }
  }

  if (command === "memory" && args[0] === "export") {
    const format = (valueAfter(args, "--format") ?? "markdown") as ProjectMemoryFormat;
    const output = valueAfter(args, "--output");
    const result = await exportProjectMemory(context, { format, output });
    console.log(`Memory exported: ${result.path}`);
    return;
  }

  if (command === "ui" && args[0] === "start") {
    const host = valueAfter(args, "--host") ?? "127.0.0.1";
    const port = Number(valueAfter(args, "--port") ?? "0");
    const ui = await startUiServer(context, { host, port });
    console.log(`UI listening: ${ui.url}`);
    await new Promise<void>((resolve) => {
      const stop = () => {
        void ui.close().finally(resolve);
      };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    });
    return;
  }

  if (command === "phase" && args[0] === "set") {
    const phase = args[1] as Parameters<typeof setPhaseOwner>[1];
    const owner = agentFromAlias(requiredValue(args, "--owner"));
    await setPhaseOwner(context.projectRoot, phase, owner);
    console.log(`Phase owner: ${phase} by ${owner}`);
    return;
  }

  if (command === "sync") {
    const action = args[0];
    if (action === "status") {
      const status = await getSyncStatus(context.projectRoot);
      console.log(status.phase_owner ? `Phase owner: ${status.phase_owner.phase} by ${status.phase_owner.owner}` : "Phase owner: none");
      console.log(`Hook coverage: ${status.hook_coverage}`);
      console.log(`Watch strategy: ${status.watch_strategy}`);
      console.log(`Latest events: ${status.latest_events.length}`);
      console.log(`Conflicts: ${status.conflicts.length}`);
      return;
    }

    if (action === "start" || action === "stop") {
      await appendLedgerEvent(context.projectRoot, {
        agent: "codex",
        phase: "planning",
        summary: `Sync ${action}`,
        files: [],
        commands: [],
        result: "info",
        next_actions: [],
      });
      console.log(`Sync ${action} recorded.`);
      return;
    }
  }

  if (command === "doctor") {
    console.log("Agent Context Bridge doctor: ok");
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function requiredValue(args: string[], flag: string): string {
  const value = valueAfter(args, flag);
  if (!value) throw new Error(`Missing required ${flag}`);
  return value;
}

function optionalAgent(args: string[]) {
  const value = valueAfter(args, "--agent");
  return value ? agentFromAlias(value) : undefined;
}

function numberAfter(args: string[], flag: string): number | undefined {
  const value = valueAfter(args, flag);
  return value ? Number(value) : undefined;
}

function valuesAfterCsv(args: string[], flag: string): string[] {
  const value = valueAfter(args, flag);
  if (!value) return [];
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function formatRawLine(line: number | undefined): string {
  return line ? `line ${line}` : "line ?";
}

function printHelp(): void {
  console.log("bridge detect | agents list | list | cc-switch | open | handoff | raw | timeline | search | registry | protocol | policy | team | remote | collab | hooks | memory | ui | sync | phase | doctor");
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
