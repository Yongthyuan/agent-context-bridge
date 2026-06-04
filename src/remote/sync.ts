import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { decryptJson, encryptJson, type EncryptedPayload } from "./encryption.ts";
import { evaluatePolicy } from "../policy/engine.ts";
import type { AgentId, BridgePolicy } from "../types.ts";

export interface RemoteStatus {
  enabled: boolean;
  reason: string;
  bundle_count: number;
}

export interface PushEncryptedBundleInput {
  projectRoot: string;
  remoteDir: string;
  keyEnv: string;
  policy: BridgePolicy;
  agent: AgentId;
  payload: unknown;
}

export interface PullEncryptedBundleInput {
  bundlePath: string;
  keyEnv: string;
  policy: BridgePolicy;
  agent: AgentId;
}

export interface PushEncryptedBundleResult {
  path: string;
  bundle_id: string;
}

export interface PullEncryptedBundleResult<T = any> {
  payload: T;
  bundle_path: string;
}

export async function remoteStatus(projectRoot: string, policy: BridgePolicy): Promise<RemoteStatus> {
  const remoteDir = path.join(projectRoot, ".agent-bridge", "remote");
  const entries = await readdir(remoteDir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return {
    enabled: policy.remote_sync.enabled,
    reason: policy.remote_sync.enabled ? "remote sync enabled by policy" : "remote sync disabled by policy",
    bundle_count: entries.filter((entry) => entry.endsWith(".bundle.json")).length,
  };
}

export async function pushEncryptedBundle(input: PushEncryptedBundleInput): Promise<PushEncryptedBundleResult> {
  const decision = evaluatePolicy(input.policy, { action: "remote.push", agent: input.agent });
  if (!decision.allowed) throw new Error(`Remote push denied by policy: ${decision.reason}`);

  const key = keyFromEnv(input.keyEnv);
  const bundleId = `bundle_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 10)}`;
  const encrypted = encryptJson(
    {
      schema_version: "1.0",
      created_at: new Date().toISOString(),
      project_root: input.projectRoot,
      agent: input.agent,
      payload: input.payload,
    },
    key,
  );

  await mkdir(input.remoteDir, { recursive: true });
  const file = path.join(input.remoteDir, `${bundleId}.bundle.json`);
  await writeFile(file, `${JSON.stringify({ bundle_id: bundleId, ...encrypted }, null, 2)}\n`, "utf8");
  return { path: file, bundle_id: bundleId };
}

export async function pullEncryptedBundle<T = any>(input: PullEncryptedBundleInput): Promise<PullEncryptedBundleResult<T>> {
  const decision = evaluatePolicy(input.policy, { action: "remote.pull", agent: input.agent });
  if (!decision.allowed) throw new Error(`Remote pull denied by policy: ${decision.reason}`);

  const parsed = JSON.parse(await readFile(input.bundlePath, "utf8")) as EncryptedPayload & { bundle_id?: string };
  const { bundle_id: _bundleId, ...encrypted } = parsed;
  const decrypted = decryptJson<{ payload: T }>(encrypted, keyFromEnv(input.keyEnv));
  return {
    payload: decrypted.payload,
    bundle_path: input.bundlePath,
  };
}

function keyFromEnv(keyEnv: string): string {
  const value = process.env[keyEnv];
  if (!value) {
    throw new Error(`Remote sync key env ${keyEnv} is not set.`);
  }
  return value;
}
