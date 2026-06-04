import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { handleMcpRequest } from "../../src/mcpServer.ts";

test("MCP server responds to initialize with tool capabilities", async () => {
  const response = await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "test-client", version: "0.0.0" },
      },
    },
    await createMcpFixture(),
  );

  assert.equal(response?.jsonrpc, "2.0");
  assert.equal(response?.id, 1);
  assert.equal(response?.result.serverInfo.name, "agent-context-bridge");
  assert.deepEqual(response?.result.capabilities, { tools: {} });
});

test("MCP server lists bridge tools with input schemas", async () => {
  const response = await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: "tools",
      method: "tools/list",
    },
    await createMcpFixture(),
  );

  const names = response?.result.tools.map((tool: { name: string }) => tool.name);
  for (const name of [
    "bridge_list_sessions",
    "bridge_open_session",
    "bridge_get_handoff_packet",
    "bridge_get_raw_excerpt",
    "bridge_get_sync_status",
    "bridge_append_ledger_event",
    "bridge_list_agents",
    "bridge_get_timeline",
    "bridge_search_events",
    "bridge_list_registry_packs",
    "bridge_validate_registry_pack",
    "bridge_get_hook_status",
    "bridge_plan_hook_install",
    "bridge_export_project_memory",
    "bridge_get_protocol_descriptor",
    "bridge_negotiate_protocol",
    "bridge_check_policy",
    "bridge_get_team_audit",
    "bridge_get_remote_status",
    "bridge_get_collab_status",
    "bridge_cc_switch_manifest",
    "bridge_cc_switch_sessions",
    "bridge_cc_switch_handoff",
  ]) {
    assert.ok(names.includes(name), `missing ${name}`);
  }
  assert.equal(response?.result.tools[0].inputSchema.type, "object");
});

test("MCP server exposes cc-switch session index JSON", async () => {
  const context = await createMcpFixture();
  const response = await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: "cc-switch",
      method: "tools/call",
      params: {
        name: "bridge_cc_switch_sessions",
        arguments: {
          target: "codex",
        },
      },
    },
    context,
  );

  assert.equal(response?.id, "cc-switch");
  assert.match(response?.result.content[0].text, /"integration_id": "agent-context-bridge"/);
  assert.match(response?.result.content[0].text, /"bridgeSelector": "claude:claude-session"/);
  assert.match(response?.result.content[0].text, /"handoffCommand": "bridge cc-switch handoff/);
});

test("MCP server calls agent bridge tools and returns concise JSON", async () => {
  const context = await createMcpFixture();
  const response = await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: "agents",
      method: "tools/call",
      params: {
        name: "bridge_search_events",
        arguments: {
          query: "npm test",
          agent: "claude",
          limit: 2,
        },
      },
    },
    context,
  );

  assert.equal(response?.id, "agents");
  assert.match(response?.result.content[0].text, /npm test/);
  assert.doesNotMatch(response?.result.content[0].text, /old_string/);
});

test("MCP server calls coordination bridge tools and returns concise JSON", async () => {
  const context = await createMcpFixture();
  const response = await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: "coordination",
      method: "tools/call",
      params: {
        name: "bridge_negotiate_protocol",
        arguments: {
          from: "codex",
          to: "claude",
        },
      },
    },
    context,
  );

  assert.equal(response?.id, "coordination");
  assert.match(response?.result.content[0].text, /"protocol_version": "1.0"/);
  assert.match(response?.result.content[0].text, /"target_agent": "claude_code"/);
});

test("MCP server calls bridge tools and returns concise text content", async () => {
  const context = await createMcpFixture();
  const response = await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "bridge_get_raw_excerpt",
        arguments: {
          session: "claude:claude-session",
          around: "npm test",
        },
      },
    },
    context,
  );

  assert.equal(response?.id, 2);
  assert.equal(response?.result.content[0].type, "text");
  assert.match(response?.result.content[0].text, /Raw Evidence: claude_code:claude-session/);
  assert.match(response?.result.content[0].text, /line 2/);
});

test("MCP server returns JSON-RPC errors for unknown methods and tools", async () => {
  const context = await createMcpFixture();
  const methodResponse = await handleMcpRequest({ jsonrpc: "2.0", id: 3, method: "missing" }, context);
  const toolResponse = await handleMcpRequest(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "missing_tool", arguments: {} },
    },
    context,
  );

  if (!methodResponse?.error || !toolResponse?.error) {
    throw new Error("Expected JSON-RPC error responses.");
  }
  assert.equal(methodResponse.error.code, -32601);
  assert.equal(toolResponse.error.code, -32602);
});

test("MCP stdio entrypoint accepts newline-delimited JSON-RPC requests", async () => {
  const context = await createMcpFixture();
  const child = spawn(process.execPath, [path.resolve("src/mcpServer.ts")], {
    cwd: context.projectRoot,
    env: {
      ...process.env,
      BRIDGE_PROJECT_ROOT: context.projectRoot,
      BRIDGE_CLAUDE_ROOTS: context.sessionRoots.claude_code[0],
      BRIDGE_CODEX_ROOTS: context.sessionRoots.codex[0],
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const output = await new Promise<string>((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      if (stdout.includes("\n")) {
        child.kill();
        resolve(stdout);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (!stdout && code !== 0 && code !== null) {
        reject(new Error(stderr || `MCP server exited with ${code}`));
      }
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list" })}\n`);
  });

  const response = JSON.parse(output.trim()) as { id: number; result: { tools: Array<{ name: string }> } };
  assert.equal(response.id, 99);
  assert.ok(response.result.tools.some((tool) => tool.name === "bridge_get_raw_excerpt"));
});

async function createMcpFixture() {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "bridge-mcp-server-"));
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
