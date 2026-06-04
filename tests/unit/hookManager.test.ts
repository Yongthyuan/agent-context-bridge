import assert from "node:assert/strict";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  getHookStatus,
  installHook,
  planHookInstall,
  uninstallHook,
} from "../../src/hooks/manager.ts";

test("reports hook status without mutating native stores", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-hooks-status-"));
  const status = await getHookStatus(projectRoot);

  assert.equal(status.hook_coverage, "partial");
  assert.ok(status.agents.some((agent) => agent.agent === "claude_code"));
  assert.ok(status.agents.every((agent) => agent.native_mutation === false));
});

test("plans hook installation as project-local actions", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-hooks-plan-"));
  const plan = await planHookInstall(projectRoot, "codex");

  assert.equal(plan.agent, "codex");
  assert.equal(plan.requires_confirmation, true);
  assert.match(plan.planned_files[0], /\.agent-bridge\/hooks\/codex\.json$/);
  assert.ok(plan.actions.some((action) => action.includes("project-local")));
});

test("install and uninstall require explicit confirmation", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-hooks-guard-"));

  await assert.rejects(() => installHook(projectRoot, "codex", { yes: false }), /requires --yes/);
  await assert.rejects(() => uninstallHook(projectRoot, "codex", { yes: false }), /requires --yes/);
});

test("confirmed install writes only a project-local hook manifest and uninstall removes it", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-hooks-install-"));
  const installed = await installHook(projectRoot, "codex", { yes: true });
  const manifest = JSON.parse(await readFile(installed.manifest_path, "utf8"));

  assert.equal(installed.installed, true);
  assert.equal(manifest.agent, "codex");
  assert.equal(manifest.native_mutation, false);

  const removed = await uninstallHook(projectRoot, "codex", { yes: true });
  assert.equal(removed.removed, true);
  await assert.rejects(() => stat(installed.manifest_path), /ENOENT/);
});

