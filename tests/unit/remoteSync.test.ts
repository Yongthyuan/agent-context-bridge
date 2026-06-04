import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { defaultPolicy, mergePolicy } from "../../src/policy/engine.ts";
import { pullEncryptedBundle, pushEncryptedBundle, remoteStatus } from "../../src/remote/sync.ts";

test("remote status is disabled by default", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-remote-status-"));
  const status = await remoteStatus(projectRoot, defaultPolicy());

  assert.equal(status.enabled, false);
  assert.match(status.reason, /disabled/i);
});

test("encrypted remote push and pull round trip without plaintext leakage", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-remote-push-"));
  const remoteDir = await mkdtemp(path.join(tmpdir(), "bridge-remote-dir-"));
  const policy = mergePolicy(defaultPolicy(), {
    remote_sync: { enabled: true, allowed_agents: ["codex"] },
  });
  const payload = {
    schema_version: "1.0",
    summary: "Sensitive coordination summary",
    ledger_events: [{ event_id: "ledger_1", summary: "Sensitive ledger event" }],
  };

  process.env.BRIDGE_TEST_SYNC_KEY = "local-secret-key";
  const pushed = await pushEncryptedBundle({
    projectRoot,
    remoteDir,
    keyEnv: "BRIDGE_TEST_SYNC_KEY",
    policy,
    agent: "codex",
    payload,
  });
  const encrypted = await readFile(pushed.path, "utf8");
  const pulled = await pullEncryptedBundle({
    bundlePath: pushed.path,
    keyEnv: "BRIDGE_TEST_SYNC_KEY",
    policy,
    agent: "codex",
  });

  assert.equal(encrypted.includes("Sensitive coordination summary"), false);
  assert.equal(pulled.payload.summary, "Sensitive coordination summary");

  process.env.BRIDGE_TEST_SYNC_KEY = "wrong-key";
  await assert.rejects(
    pullEncryptedBundle({
      bundlePath: pushed.path,
      keyEnv: "BRIDGE_TEST_SYNC_KEY",
      policy,
      agent: "codex",
    }),
    /decrypt/i,
  );
});

test("remote push is denied by default policy", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-remote-deny-"));
  const remoteDir = await mkdtemp(path.join(tmpdir(), "bridge-remote-deny-dir-"));
  process.env.BRIDGE_TEST_SYNC_KEY = "local-secret-key";

  await assert.rejects(
    pushEncryptedBundle({
      projectRoot,
      remoteDir,
      keyEnv: "BRIDGE_TEST_SYNC_KEY",
      policy: defaultPolicy(),
      agent: "codex",
      payload: { summary: "denied" },
    }),
    /policy/i,
  );
});
