import { access, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";

import { toFilesystemPath, toInternalPosixPath } from "./paths.ts";
import { defaultPolicy, mergePolicy } from "./policy/engine.ts";
import type { AgentId, BridgeConfig, SessionRoots } from "./types.ts";

interface LoadBridgeConfigOptions {
  projectRoot: string;
  homeDir?: string;
}

const CONFIG_FILES = [path.join(".agent-bridge", "config.json"), ".agent-bridge-config.json"];
const PACKAGE_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export async function loadBridgeConfig(options: LoadBridgeConfigOptions): Promise<BridgeConfig> {
  const homeDir = options.homeDir ?? os.homedir();
  const projectRootFs = toFilesystemPath(options.projectRoot);
  const projectRoot = toInternalPosixPath(options.projectRoot);
  const configPath = await firstExistingConfigPath(projectRootFs);
  const overrides = configPath ? (JSON.parse(await readFile(configPath, "utf8")) as Partial<BridgeConfig>) : {};

  if (overrides.platform !== undefined && overrides.platform !== "linux-wsl") {
    throw new Error('Agent Context Bridge only supports platform "linux-wsl"');
  }

  const merged = await validateBridgeConfig(mergeBridgeConfig(defaultBridgeConfig(projectRoot), overrides));

  merged.project_root = toInternalPosixPath(merged.project_root);
  merged.session_roots = expandSessionRoots(merged.session_roots, homeDir);

  return merged;
}

function mergeBridgeConfig(defaults: BridgeConfig, overrides: Partial<BridgeConfig>): BridgeConfig {
  return {
    ...defaults,
    ...overrides,
    session_roots: {
      ...defaults.session_roots,
      ...(overrides.session_roots ?? {}),
    },
    privacy: {
      ...defaults.privacy,
      ...(overrides.privacy ?? {}),
    },
    feature_flags: {
      ...defaults.feature_flags,
      ...(overrides.feature_flags ?? {}),
    },
    policy: mergePolicy(defaults.policy, overrides.policy ?? {}),
  };
}

async function validateBridgeConfig(value: unknown): Promise<BridgeConfig> {
  try {
    const z = await loadZodIfInstalled();
    if (!z) {
      return validateBridgeConfigManually(value);
    }

    const schema = z.object({
      schema_version: z.literal("1.0"),
      platform: z.literal("linux-wsl"),
      native_stub_mode: z.boolean(),
      context_mode: z.literal("summary+evidence"),
      raw_max_chars: z.number().int().positive(),
      sync_mode: z.literal("single_driver"),
      project_root: z.string().min(1),
      session_roots: z.object({
        claude_code: z.array(z.string().min(1)),
        codex: z.array(z.string().min(1)),
        gemini_cli: z.array(z.string().min(1)),
        opencode: z.array(z.string().min(1)),
        cursor: z.array(z.string().min(1)),
        aider: z.array(z.string().min(1)),
      }),
      privacy: z.object({
        local_only: z.boolean(),
        redact_secrets: z.boolean(),
      }),
      feature_flags: z.object({
        browser_ui: z.boolean(),
        registry_marketplace: z.boolean(),
        hook_manager: z.boolean(),
        project_memory_export: z.boolean(),
        native_stub: z.boolean(),
        remote_sync: z.boolean(),
        llm_summary: z.boolean(),
      }),
      policy: z.object({
        schema_version: z.literal("1.0"),
        remote_sync: z.object({
          enabled: z.boolean(),
          allowed_agents: z.array(z.string().min(1)),
        }),
        native_mutation: z.object({
          enabled: z.boolean(),
          allowed_agents: z.array(z.string().min(1)),
        }),
        raw_access: z.object({
          allow_full_raw: z.boolean(),
          max_chars: z.number().int().positive(),
        }),
        collaboration: z.object({
          allowed_agents: z.array(z.string().min(1)),
          require_owner_for_turns: z.boolean(),
        }),
      }),
    });
    return schema.parse(value) as BridgeConfig;
  } catch (error) {
    if (isMissingZod(error)) {
      return validateBridgeConfigManually(value);
    }

    throw new Error(`Invalid bridge config: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function loadZodIfInstalled(): Promise<ZodLike | undefined> {
  const localZodPackage = path.join(PACKAGE_ROOT, "node_modules", "zod", "package.json");
  if (!(await pathExists(localZodPackage))) {
    return undefined;
  }

  const zodModule = await import("zod");
  return (zodModule as unknown as { z?: ZodLike; default?: ZodLike }).z ?? (zodModule as unknown as { default?: ZodLike }).default;
}

interface ZodLike {
  object(shape: Record<string, unknown>): { parse(input: unknown): unknown };
  literal(value: unknown): unknown;
  boolean(): unknown;
  number(): { int(): { positive(): unknown } };
  string(): { min(length: number): unknown };
  array(item: unknown): unknown;
}

function validateBridgeConfigManually(value: unknown): BridgeConfig {
  const record = asRecord(value);
  const sessionRoots = asRecord(record?.session_roots);
  const privacy = asRecord(record?.privacy);

  const valid =
    record?.schema_version === "1.0" &&
    record.platform === "linux-wsl" &&
    typeof record.native_stub_mode === "boolean" &&
    record.context_mode === "summary+evidence" &&
    Number.isInteger(record.raw_max_chars) &&
    Number(record.raw_max_chars) > 0 &&
    record.sync_mode === "single_driver" &&
    typeof record.project_root === "string" &&
    record.project_root.length > 0 &&
    Array.isArray(sessionRoots?.claude_code) &&
    sessionRoots.claude_code.every((entry) => typeof entry === "string" && entry.length > 0) &&
    Array.isArray(sessionRoots?.codex) &&
    sessionRoots.codex.every((entry) => typeof entry === "string" && entry.length > 0) &&
    Array.isArray(sessionRoots?.gemini_cli) &&
    sessionRoots.gemini_cli.every((entry) => typeof entry === "string" && entry.length > 0) &&
    Array.isArray(sessionRoots?.opencode) &&
    sessionRoots.opencode.every((entry) => typeof entry === "string" && entry.length > 0) &&
    Array.isArray(sessionRoots?.cursor) &&
    sessionRoots.cursor.every((entry) => typeof entry === "string" && entry.length > 0) &&
    Array.isArray(sessionRoots?.aider) &&
    sessionRoots.aider.every((entry) => typeof entry === "string" && entry.length > 0) &&
    typeof privacy?.local_only === "boolean" &&
    typeof privacy.redact_secrets === "boolean" &&
    isValidFeatureFlags(asRecord(record?.feature_flags)) &&
    isValidPolicy(asRecord(record?.policy));

  if (!valid) {
    throw new Error("Invalid bridge config: expected Agent Context Bridge 1.0 linux-wsl config schema");
  }

  return record as unknown as BridgeConfig;
}

function isMissingZod(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ERR_MODULE_NOT_FOUND";
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

export function defaultBridgeConfig(projectRoot: string): BridgeConfig {
  return {
    schema_version: "1.0",
    platform: "linux-wsl",
    native_stub_mode: false,
    context_mode: "summary+evidence",
    raw_max_chars: 20_000,
    sync_mode: "single_driver",
    project_root: projectRoot,
    session_roots: {
      claude_code: ["~/.claude/projects"],
      codex: ["~/.codex/sessions"],
      gemini_cli: ["~/.gemini"],
      opencode: ["~/.local/share/opencode", "~/.opencode"],
      cursor: ["~/.cursor", "~/.config/Cursor"],
      aider: ["~/.aider"],
    },
    privacy: {
      local_only: true,
      redact_secrets: true,
    },
    feature_flags: {
      browser_ui: true,
      registry_marketplace: true,
      hook_manager: true,
      project_memory_export: true,
      native_stub: false,
      remote_sync: false,
      llm_summary: false,
    },
    policy: defaultPolicy(),
  };
}

function expandSessionRoots(sessionRoots: SessionRoots, homeDir: string): SessionRoots {
  const expanded: Partial<Record<AgentId, string[]>> = {};
  for (const [agentId, entries] of Object.entries(sessionRoots)) {
    expanded[agentId as AgentId] = entries.map((entry) => expandHome(entry, homeDir));
  }
  return expanded as SessionRoots;
}

function isValidFeatureFlags(featureFlags: Record<string, unknown> | undefined): boolean {
  return (
    typeof featureFlags?.browser_ui === "boolean" &&
    typeof featureFlags.registry_marketplace === "boolean" &&
    typeof featureFlags.hook_manager === "boolean" &&
    typeof featureFlags.project_memory_export === "boolean" &&
    typeof featureFlags.native_stub === "boolean" &&
    typeof featureFlags.remote_sync === "boolean" &&
    typeof featureFlags.llm_summary === "boolean"
  );
}

function isValidPolicy(policy: Record<string, unknown> | undefined): boolean {
  const remoteSync = asRecord(policy?.remote_sync);
  const nativeMutation = asRecord(policy?.native_mutation);
  const rawAccess = asRecord(policy?.raw_access);
  const collaboration = asRecord(policy?.collaboration);
  return (
    policy?.schema_version === "1.0" &&
    typeof remoteSync?.enabled === "boolean" &&
    Array.isArray(remoteSync.allowed_agents) &&
    typeof nativeMutation?.enabled === "boolean" &&
    Array.isArray(nativeMutation.allowed_agents) &&
    typeof rawAccess?.allow_full_raw === "boolean" &&
    Number.isInteger(rawAccess.max_chars) &&
    Number(rawAccess.max_chars) > 0 &&
    Array.isArray(collaboration?.allowed_agents) &&
    typeof collaboration.require_owner_for_turns === "boolean"
  );
}

function expandHome(value: string, homeDir: string): string {
  if (value === "~") {
    return toInternalPosixPath(homeDir);
  }

  if (value.startsWith("~/")) {
    return toInternalPosixPath(path.posix.join(homeDir, value.slice(2)));
  }

  return toInternalPosixPath(value);
}

async function pathExists(value: string): Promise<boolean> {
  try {
    await access(value);
    return true;
  } catch {
    return false;
  }
}

async function firstExistingConfigPath(projectRoot: string): Promise<string | undefined> {
  for (const configFile of CONFIG_FILES) {
    const candidate = path.join(projectRoot, configFile);
    if (await pathExists(candidate)) {
      return candidate;
    }
  }

  return undefined;
}
