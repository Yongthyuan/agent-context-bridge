import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  installRegistryPack,
  listBuiltInRegistryPacks,
  negotiateRegistryPacks,
  registryPackById,
  validateRegistryPack,
} from "../../src/registry/marketplace.ts";
import { loadRegistry } from "../../src/registry.ts";
import { ensureBridgeStorage } from "../../src/storage.ts";

test("lists V2 built-in registry packs", () => {
  assert.deepEqual(
    listBuiltInRegistryPacks().map((pack) => pack.id),
    ["core-v1", "v2-gemini", "v2-opencode", "v2-cursor", "v2-aider", "v3-protocol"],
  );
});

test("validates built-in packs and rejects malformed mappings", () => {
  assert.equal(validateRegistryPack(listBuiltInRegistryPacks()[1]).valid, true);

  assert.match(
    validateRegistryPack({
      schema_version: "1.0",
      id: "bad-missing-source",
      display_name: "Bad",
      mappings: [{ source_tool: "Bash" }],
    }).errors.join("\n"),
    /source_agent/,
  );

  assert.match(
    validateRegistryPack({
      schema_version: "1.0",
      id: "bad-op",
      display_name: "Bad",
      mappings: [
        {
          source_agent: "claude_code",
          source_tool: "Bash",
          canonical_op: "bad.op",
          target_agent: "gemini_cli",
          equivalence: "exact",
          replayable: "full",
          risk: "low",
          explanation: "bad",
        },
      ],
    }).errors.join("\n"),
    /canonical_op/,
  );

  assert.match(
    validateRegistryPack({
      schema_version: "1.0",
      id: "bad-duplicate",
      display_name: "Bad",
      mappings: [
        validMapping("Bash"),
        validMapping("bash"),
      ],
    }).errors.join("\n"),
    /duplicate/i,
  );
});

test("installs a built-in pack into project-local registry packs and loadRegistry reads it", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-pack-install-"));
  await ensureBridgeStorage(projectRoot, { homeDir: "/home/user" });

  const result = await installRegistryPack(projectRoot, "v2-gemini");
  const installed = JSON.parse(await readFile(result.path, "utf8"));
  const registry = await loadRegistry(projectRoot);

  assert.equal(result.pack.id, "v2-gemini");
  assert.equal(installed.id, "v2-gemini");
  assert.equal(registry.findMapping("claude_code", "Bash", "gemini_cli")?.target_equivalent, "run_shell_command");
});

test("validates registry pack files from disk", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "bridge-pack-file-"));
  const file = path.join(dir, "pack.json");
  await writeFile(file, JSON.stringify({ schema_version: "1.0", id: "bad", mappings: [] }));

  const parsed = JSON.parse(await readFile(file, "utf8"));
  const result = validateRegistryPack(parsed);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("display_name")));
});

test("V3 registry packs declare compatibility and negotiate agent pairs", () => {
  const pack = registryPackById("v3-protocol");
  const validation = validateRegistryPack(pack);
  const report = negotiateRegistryPacks({
    packs: listBuiltInRegistryPacks(),
    sourceAgent: "codex",
    targetAgent: "claude_code",
  });

  assert.equal(validation.valid, true);
  assert.equal(pack.registry_version, "3.0");
  assert.ok(pack.compatible_protocols?.includes("3.0"));
  assert.equal(report.protocol_version, "3.0");
  assert.equal(report.source_agent, "codex");
  assert.equal(report.target_agent, "claude_code");
  assert.ok(report.compatible_packs.some((entry) => entry.id === "v3-protocol"));
  assert.ok(report.mappings.some((mapping) => mapping.source_tool === "exec_command"));
});

function validMapping(sourceTool: string) {
  return {
    source_agent: "claude_code",
    source_tool: sourceTool,
    canonical_op: "shell.exec",
    target_agent: "gemini_cli",
    target_equivalent: "run_shell_command",
    equivalence: "exact",
    replayable: "full",
    risk: "low",
    explanation: "valid",
  };
}
