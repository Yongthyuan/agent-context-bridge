import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { resolveProjectIdentity } from "../../src/projectIdentity.ts";

test("resolves canonical path, nearest git root, remote URL, and stable workspace hash", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bridge-project-"));
  const nested = path.join(root, "packages", "bridge");
  await mkdir(path.join(root, ".git"), { recursive: true });
  await mkdir(path.join(root, ".git", "refs"), { recursive: true });
  await mkdir(nested, { recursive: true });
  await writeFile(
    path.join(root, ".git", "config"),
    "[remote \"origin\"]\n\turl = git@github.com:example/agent-context-bridge.git\n",
  );

  const identity = await resolveProjectIdentity(nested);
  const repeated = await resolveProjectIdentity(nested);

  assert.equal(identity.cwd, toPosix(nested));
  assert.equal(identity.git_root, toPosix(root));
  assert.equal(identity.git_remote_url, "git@github.com:example/agent-context-bridge.git");
  assert.equal(identity.canonical_path, toPosix(nested));
  assert.equal(identity.workspace_hash, repeated.workspace_hash);
  assert.match(identity.workspace_hash, /^[a-f0-9]{16}$/);
});

function toPosix(value: string): string {
  return value.replaceAll("\\", "/");
}
