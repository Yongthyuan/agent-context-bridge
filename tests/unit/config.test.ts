import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { loadBridgeConfig } from "../../src/config.ts";

test("loads defaults with the project root and expanded home session roots", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-default-config-"));
  const config = await loadBridgeConfig({ projectRoot, homeDir: "/home/user" });

  assert.equal(config.schema_version, "1.0");
  assert.equal(config.platform, "linux-wsl");
  assert.equal(config.project_root, projectRoot.replaceAll("\\", "/"));
  assert.equal(config.native_stub_mode, false);
  assert.deepEqual(config.session_roots.claude_code, ["/home/user/.claude/projects"]);
  assert.deepEqual(config.session_roots.codex, ["/home/user/.codex/sessions"]);
  assert.deepEqual(config.session_roots.gemini_cli, ["/home/user/.gemini"]);
  assert.deepEqual(config.session_roots.opencode, ["/home/user/.local/share/opencode", "/home/user/.opencode"]);
  assert.deepEqual(config.session_roots.cursor, ["/home/user/.cursor", "/home/user/.config/Cursor"]);
  assert.deepEqual(config.session_roots.aider, ["/home/user/.aider"]);
  assert.deepEqual(config.feature_flags, {
    browser_ui: true,
    registry_marketplace: true,
    hook_manager: true,
    project_memory_export: true,
    native_stub: false,
    remote_sync: false,
    llm_summary: false,
  });
});

test("stores WSL UNC project roots as Linux internal POSIX paths", async () => {
  const config = await loadBridgeConfig({
    projectRoot: "\\\\wsl.localhost\\Ubuntu\\home\\user\\projects\\agent-context-bridge",
    homeDir: "/home/user",
  });

  assert.equal(config.project_root, "/home/user/projects/agent-context-bridge");
});

test("rejects non Linux/WSL platform mode", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "bridge-config-"));
  await writeFile(
    path.join(dir, ".agent-bridge-config.json"),
    JSON.stringify({ platform: "windows", project_root: "/workspace/agent-context-bridge" }),
  );

  await assert.rejects(
    () => loadBridgeConfig({ projectRoot: dir, homeDir: "/home/user" }),
    /Agent Context Bridge only supports platform "linux-wsl"/,
  );
});

test("loads config files and fills defaults in memory", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "bridge-config-"));
  await mkdir(path.join(dir, ".agent-bridge"), { recursive: true });
  await writeFile(
    path.join(dir, ".agent-bridge", "config.json"),
    JSON.stringify({
      schema_version: "1.0",
      platform: "linux-wsl",
      native_stub_mode: false,
      context_mode: "summary+evidence",
      raw_max_chars: 20000,
      sync_mode: "single_driver",
      project_root: dir,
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

  const config = await loadBridgeConfig({ projectRoot: dir, homeDir: "/home/user" });

  assert.equal(config.schema_version, "1.0");
  assert.deepEqual(config.session_roots.gemini_cli, ["/home/user/.gemini"]);
  assert.equal(config.feature_flags.browser_ui, true);
  assert.equal(config.feature_flags.native_stub, false);
});

test("rejects invalid config values through schema validation", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "bridge-invalid-config-"));
  await mkdir(path.join(dir, ".agent-bridge"), { recursive: true });
  await writeFile(
    path.join(dir, ".agent-bridge", "config.json"),
    JSON.stringify({
      platform: "linux-wsl",
      project_root: dir,
      raw_max_chars: 0,
      session_roots: { claude_code: "~/.claude/projects", codex: ["~/.codex/sessions"] },
    }),
  );

  await assert.rejects(
    () => loadBridgeConfig({ projectRoot: dir, homeDir: "/home/user" }),
    /Invalid bridge config/,
  );
});
