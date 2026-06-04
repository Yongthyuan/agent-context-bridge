import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { loadBridgeConfig } from "../../src/config.ts";
import { loadRegistry } from "../../src/registry.ts";
import { ensureBridgeStorage } from "../../src/storage.ts";
import { createNativeStub } from "../../src/stub.ts";

test("initializes project-local bridge storage with config and registry data files", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-storage-"));
  await ensureBridgeStorage(projectRoot, { homeDir: "/home/user" });

  for (const relative of [
    ".agent-bridge",
    ".agent-bridge/packets",
    ".agent-bridge/raw",
    ".agent-bridge/registry",
    ".agent-bridge/registry/packs",
    ".agent-bridge/cache",
    ".agent-bridge/exports",
    ".agent-bridge/ui",
  ]) {
    assert.ok((await stat(path.join(projectRoot, relative))).isDirectory());
  }

  const config = JSON.parse(await readFile(path.join(projectRoot, ".agent-bridge", "config.json"), "utf8"));
  assert.equal(config.native_stub_mode, false);
  assert.equal(config.project_root, projectRoot.replaceAll("\\", "/"));
  assert.equal(config.feature_flags.browser_ui, true);
  assert.deepEqual(config.session_roots.gemini_cli, ["~/.gemini"]);

  const registry = JSON.parse(await readFile(path.join(projectRoot, ".agent-bridge", "registry", "default-mappings.json"), "utf8"));
  assert.ok(registry.mappings.some((mapping: { source_tool: string }) => mapping.source_tool === "Bash"));
});

test("loads project config from .agent-bridge/config.json", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-config-storage-"));
  await ensureBridgeStorage(projectRoot, { homeDir: "/home/user" });

  const config = await loadBridgeConfig({ projectRoot, homeDir: "/home/user" });
  assert.equal(config.project_root, projectRoot.replaceAll("\\", "/"));
  assert.deepEqual(config.session_roots.codex, ["/home/user/.codex/sessions"]);
});

test("normalizes stale WSL UNC project_root in existing bridge config", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-storage-migrate-"));
  await mkdir(path.join(projectRoot, ".agent-bridge"), { recursive: true });
  await writeFile(
    path.join(projectRoot, ".agent-bridge", "config.json"),
    JSON.stringify({
      schema_version: "1.0",
      platform: "linux-wsl",
      native_stub_mode: false,
      context_mode: "summary+evidence",
      raw_max_chars: 20000,
      sync_mode: "single_driver",
      project_root: "\\\\wsl.localhost\\Ubuntu\\home\\user\\projects\\agent-context-bridge",
      session_roots: {
        claude_code: ["~/.claude/projects"],
        codex: ["~/.codex/sessions"],
      },
      privacy: {
        local_only: true,
        redact_secrets: true,
      },
    }),
  );

  await ensureBridgeStorage(projectRoot, { homeDir: "/home/user" });

  const config = JSON.parse(await readFile(path.join(projectRoot, ".agent-bridge", "config.json"), "utf8"));
  assert.equal(config.project_root, "/home/user/projects/agent-context-bridge");
});

test("loads registry mappings from project-local JSON files", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-registry-storage-"));
  await ensureBridgeStorage(projectRoot, { homeDir: "/home/user" });

  const registry = await loadRegistry(projectRoot);
  assert.equal(registry.findMapping("claude_code", "Bash", "codex")?.canonical_op, "shell.exec");
});

test("native stub creation is disabled unless explicitly enabled", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-stub-"));
  const config = await loadBridgeConfig({ projectRoot, homeDir: "/home/user" });

  await assert.rejects(
    () => createNativeStub(config, { targetAgent: "codex", title: "[Claude] imported", body: "packet ref" }),
    /Native stub mode is disabled/,
  );
});

test("native stub mode writes an explicit imported-context stub without fake tool chains", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-stub-enabled-"));
  const config = {
    ...(await loadBridgeConfig({ projectRoot, homeDir: "/home/user" })),
    native_stub_mode: true,
  };

  const result = await createNativeStub(config, {
    targetAgent: "codex",
    title: "[Claude] Parser fix",
    body: "Packet: .agent-bridge/packets/parser.md",
  });
  if (!result.path) {
    throw new Error("Expected native stub path.");
  }
  const stub = await readFile(result.path, "utf8");

  assert.equal(result.created, true);
  assert.match(stub, /Imported context packet/);
  assert.match(stub, /never claims native resume equivalence/);
  assert.doesNotMatch(stub, /tool_use_id|function_call_id/);
});
