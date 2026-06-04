import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { startUiServer } from "../../src/ui/server.ts";

test("UI server serves the workbench shell and V2 JSON endpoints", async () => {
  const context = await createUiFixture();
  const ui = await startUiServer(context, { host: "127.0.0.1", port: 0 });
  try {
    const html = await text(`${ui.url}/`);
    assert.match(html, /Agent Context Bridge/);
    assert.match(html, /id="app"/);

    const agents = await json(`${ui.url}/api/agents`);
    assert.ok(agents.agents.some((agent: { id: string }) => agent.id === "gemini_cli"));

    const sessions = await json(`${ui.url}/api/sessions`);
    assert.equal(sessions.sessions.length, 2);

    const timeline = await json(`${ui.url}/api/timeline?limit=2`);
    assert.equal(timeline.timeline.length, 2);
    assert.ok(timeline.timeline[0].raw_ref);

    const search = await json(`${ui.url}/api/search?q=npm%20test`);
    assert.ok(search.results.some((result: { snippet: string }) => result.snippet.includes("npm test")));

    const sync = await json(`${ui.url}/api/sync/status`);
    assert.equal(sync.hook_coverage, "partial");

    const packs = await json(`${ui.url}/api/registry/packs`);
    assert.ok(packs.packs.some((pack: { id: string }) => pack.id === "v2-gemini"));

    const protocol = await json(`${ui.url}/api/protocol`);
    assert.equal(protocol.protocol_version, "3.0");

    const policy = await json(`${ui.url}/api/policy/check?action=remote.push&agent=codex`);
    assert.equal(policy.allowed, false);

    const team = await json(`${ui.url}/api/team/audit`);
    assert.equal(team.valid, true);

    const remote = await json(`${ui.url}/api/remote/status`);
    assert.equal(remote.enabled, false);

    const collab = await json(`${ui.url}/api/collab/status`);
    assert.equal(collab.schema_version, "3.0");
  } finally {
    await ui.close();
  }
});

async function text(url: string): Promise<string> {
  const response = await fetch(url);
  assert.equal(response.status, 200);
  return response.text();
}

async function json(url: string): Promise<any> {
  const response = await fetch(url);
  assert.equal(response.status, 200);
  return response.json();
}

async function createUiFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-ui-"));
  const claudeRoot = path.join(projectRoot, "native", "claude");
  const codexRoot = path.join(projectRoot, "native", "codex");
  await mkdir(claudeRoot, { recursive: true });
  await mkdir(codexRoot, { recursive: true });
  await copyFile(path.join("tests", "fixtures", "claude-session.jsonl"), path.join(claudeRoot, "claude-session.jsonl"));
  await copyFile(path.join("tests", "fixtures", "codex-session.jsonl"), path.join(codexRoot, "codex-session.jsonl"));
  for (const file of [path.join(claudeRoot, "claude-session.jsonl"), path.join(codexRoot, "codex-session.jsonl")]) {
    const contents = await readFile(file, "utf8");
    await writeFile(file, contents.replaceAll("/workspace/agent-context-bridge", projectRoot.replaceAll("\\", "/")));
  }
  return {
    projectRoot,
    sessionRoots: {
      claude_code: [claudeRoot],
      codex: [codexRoot],
    },
  };
}
