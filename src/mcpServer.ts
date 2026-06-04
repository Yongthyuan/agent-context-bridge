#!/usr/bin/env node
import {
  bridge_append_ledger_event,
  bridge_cc_switch_handoff,
  bridge_cc_switch_manifest,
  bridge_cc_switch_sessions,
  bridge_check_policy,
  bridge_export_project_memory,
  bridge_get_collab_status,
  bridge_get_handoff_packet,
  bridge_get_hook_status,
  bridge_get_protocol_descriptor,
  bridge_get_raw_excerpt,
  bridge_get_remote_status,
  bridge_get_sync_status,
  bridge_get_team_audit,
  bridge_get_timeline,
  bridge_list_sessions,
  bridge_list_agents,
  bridge_list_registry_packs,
  bridge_negotiate_protocol,
  bridge_negotiate_registry,
  bridge_open_session,
  bridge_plan_hook_install,
  bridge_search_events,
  bridge_validate_registry_pack,
  type McpContext,
} from "./mcp.ts";
import { createServiceContextFromEnv } from "./service.ts";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: any;
  error?: {
    code: number;
    message: string;
  };
}

type ToolHandler = (context: McpContext, args: Record<string, unknown>) => Promise<unknown>;

const TOOL_HANDLERS: Record<string, ToolHandler> = {
  bridge_list_sessions: async (context) => bridge_list_sessions(context),
  bridge_cc_switch_manifest: async (context) => bridge_cc_switch_manifest(context),
  bridge_cc_switch_sessions: async (context, args) =>
    bridge_cc_switch_sessions({ ...context, ...args } as Parameters<typeof bridge_cc_switch_sessions>[0]),
  bridge_cc_switch_handoff: async (context, args) =>
    bridge_cc_switch_handoff({ ...context, ...args } as Parameters<typeof bridge_cc_switch_handoff>[0]),
  bridge_open_session: async (context, args) => bridge_open_session({ ...context, ...args } as Parameters<typeof bridge_open_session>[0]),
  bridge_get_handoff_packet: async (context, args) =>
    bridge_get_handoff_packet({ ...context, ...args } as Parameters<typeof bridge_get_handoff_packet>[0]),
  bridge_get_raw_excerpt: async (context, args) =>
    bridge_get_raw_excerpt({ ...context, ...args } as Parameters<typeof bridge_get_raw_excerpt>[0]),
  bridge_get_sync_status: async (context) => bridge_get_sync_status(context),
  bridge_append_ledger_event: async (context, args) =>
    bridge_append_ledger_event({ ...context, ...args } as Parameters<typeof bridge_append_ledger_event>[0]),
  bridge_list_agents: async (context) => bridge_list_agents(context),
  bridge_get_timeline: async (context, args) => bridge_get_timeline({ ...context, ...args } as Parameters<typeof bridge_get_timeline>[0]),
  bridge_search_events: async (context, args) => bridge_search_events({ ...context, ...args } as Parameters<typeof bridge_search_events>[0]),
  bridge_list_registry_packs: async (context) => bridge_list_registry_packs(context),
  bridge_validate_registry_pack: async (context, args) =>
    bridge_validate_registry_pack({ ...context, ...args } as Parameters<typeof bridge_validate_registry_pack>[0]),
  bridge_get_hook_status: async (context, args) => bridge_get_hook_status({ ...context, ...args } as Parameters<typeof bridge_get_hook_status>[0]),
  bridge_plan_hook_install: async (context, args) =>
    bridge_plan_hook_install({ ...context, ...args } as Parameters<typeof bridge_plan_hook_install>[0]),
  bridge_export_project_memory: async (context, args) =>
    bridge_export_project_memory({ ...context, ...args } as Parameters<typeof bridge_export_project_memory>[0]),
  bridge_get_protocol_descriptor: async (context) => bridge_get_protocol_descriptor(context),
  bridge_negotiate_protocol: async (context, args) =>
    bridge_negotiate_protocol({ ...context, ...args } as Parameters<typeof bridge_negotiate_protocol>[0]),
  bridge_negotiate_registry: async (context, args) =>
    bridge_negotiate_registry({ ...context, ...args } as Parameters<typeof bridge_negotiate_registry>[0]),
  bridge_check_policy: async (context, args) => bridge_check_policy({ ...context, ...args } as Parameters<typeof bridge_check_policy>[0]),
  bridge_get_team_audit: async (context) => bridge_get_team_audit(context),
  bridge_get_remote_status: async (context) => bridge_get_remote_status(context),
  bridge_get_collab_status: async (context) => bridge_get_collab_status(context),
};

export async function handleMcpRequest(request: JsonRpcRequest, context: McpContext): Promise<JsonRpcResponse | undefined> {
  if (request.id === undefined || request.id === null) {
    return undefined;
  }

  try {
    if (request.method === "initialize") {
      return ok(request.id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: {
          name: "agent-context-bridge",
          version: "0.1.0",
        },
      });
    }

    if (request.method === "tools/list") {
      return ok(request.id, { tools: toolDefinitions() });
    }

    if (request.method === "tools/call") {
      const params = request.params ?? {};
      const name = typeof params.name === "string" ? params.name : "";
      const args = isRecord(params.arguments) ? params.arguments : {};
      const handler = TOOL_HANDLERS[name];
      if (!handler) {
        return fail(request.id, -32602, `Unknown tool: ${name || "<missing>"}`);
      }

      const result = await handler(context, args);
      return ok(request.id, {
        content: [
          {
            type: "text",
            text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
          },
        ],
      });
    }

    return fail(request.id, -32601, `Method not found: ${request.method}`);
  } catch (error) {
    return fail(request.id, -32000, error instanceof Error ? error.message : String(error));
  }
}

export function toolDefinitions() {
  return [
    tool("bridge_list_sessions", "List detected Claude Code and Codex sessions for the project.", {}),
    tool("bridge_cc_switch_manifest", "Return a CC Switch install manifest for this local bridge MCP server.", {}),
    tool("bridge_cc_switch_sessions", "Return CC Switch-style session metadata with bridge handoff commands.", {
      target: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
    }),
    tool("bridge_cc_switch_handoff", "Create a CC Switch selected-session handoff packet.", {
      session: { type: "string", description: "Bridge selector, e.g. claude:<id> or codex:<id>." },
      target: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
    }),
    tool("bridge_open_session", "Render a handoff packet for an explicit session selector.", {
      session: { type: "string", description: "Session selector, e.g. claude:<id> or codex:<id>." },
      target: { type: "string", enum: ["claude", "codex", "claude_code"] },
    }),
    tool("bridge_get_handoff_packet", "Create a concise target-agent handoff packet.", {
      from: { type: "string", enum: ["claude", "codex", "claude_code"] },
      to: { type: "string", enum: ["claude", "codex", "claude_code"] },
      latest: { type: "boolean" },
      sessionId: { type: "string" },
    }),
    tool("bridge_get_raw_excerpt", "Read bounded raw evidence for a session.", {
      session: { type: "string", description: "Session selector, e.g. claude:<id> or codex:<id>." },
      around: { type: "string" },
      tool: { type: "string" },
      sinceCompact: { type: "boolean" },
      maxChars: { type: "number" },
    }),
    tool("bridge_get_sync_status", "Return relay ledger sync status.", {}),
    tool("bridge_append_ledger_event", "Append one relay ledger event.", {
      agent: { type: "string", enum: ["claude_code", "codex"] },
      phase: { type: "string", enum: ["planning", "implementation", "verification", "review"] },
      summary: { type: "string" },
      files: { type: "array", items: { type: "string" } },
      commands: { type: "array", items: { type: "string" } },
      result: { type: "string", enum: ["passed", "failed", "blocked", "info"] },
      next_actions: { type: "array", items: { type: "string" } },
      raw_ref: { type: "string" },
    }),
    tool("bridge_list_agents", "List built-in V2 agent definitions and aliases.", {}),
    tool("bridge_get_timeline", "Return bounded normalized timeline entries with raw refs.", {
      agent: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
      sessionId: { type: "string" },
      op: { type: "string" },
      limit: { type: "number" },
    }),
    tool("bridge_search_events", "Search normalized events and return bounded snippets with raw refs.", {
      query: { type: "string" },
      q: { type: "string" },
      agent: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
      op: { type: "string" },
      tool: { type: "string" },
      limit: { type: "number" },
    }),
    tool("bridge_list_registry_packs", "List local built-in registry packs.", {}),
    tool("bridge_validate_registry_pack", "Validate a local built-in registry pack.", {
      pack: { type: "string" },
    }),
    tool("bridge_get_hook_status", "Return non-mutating hook manager status.", {
      agent: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
    }),
    tool("bridge_plan_hook_install", "Return a non-mutating hook install plan.", {
      agent: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
    }),
    tool("bridge_export_project_memory", "Export project memory to project-local Markdown or JSON.", {
      format: { type: "string", enum: ["markdown", "json"] },
      output: { type: "string" },
    }),
    tool("bridge_get_protocol_descriptor", "Return the V3 Agent Context Compatibility Protocol descriptor.", {}),
    tool("bridge_negotiate_protocol", "Negotiate V3 compatibility between two agents.", {
      from: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
      to: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
    }),
    tool("bridge_negotiate_registry", "Negotiate local registry pack compatibility between two agents.", {
      from: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
      to: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
    }),
    tool("bridge_check_policy", "Evaluate a V3 local policy action.", {
      action: { type: "string", enum: ["remote.push", "remote.pull", "native.write", "raw.full", "raw.excerpt", "collab.turn"] },
      agent: { type: "string", enum: ["claude", "codex", "gemini", "opencode", "cursor", "aider"] },
      rawChars: { type: "number" },
    }),
    tool("bridge_get_team_audit", "Audit the V3 hash-chained team ledger.", {}),
    tool("bridge_get_remote_status", "Return V3 encrypted remote sync status.", {}),
    tool("bridge_get_collab_status", "Return V3 collaboration session status.", {}),
  ];
}

async function runStdioServer(): Promise<void> {
  const context = await createServiceContextFromEnv();
  let buffer = "";

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      void handleLine(line, context);
    }
  });
}

async function handleLine(line: string, context: McpContext): Promise<void> {
  if (!line.trim()) return;
  const response = await handleMcpRequest(JSON.parse(line) as JsonRpcRequest, context);
  if (response) {
    process.stdout.write(`${JSON.stringify(response)}\n`);
  }
}

function ok(id: string | number | null, result: Record<string, unknown>): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function fail(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function tool(name: string, description: string, properties: Record<string, unknown>) {
  return {
    name,
    description,
    inputSchema: {
      type: "object",
      properties,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

if (isDirectEntrypoint(process.argv[1])) {
  void runStdioServer();
}

function isDirectEntrypoint(entrypoint: string | undefined): boolean {
  const normalized = entrypoint?.replaceAll("\\", "/") ?? "";
  return normalized.endsWith("mcpServer.ts") || normalized.endsWith("mcpServer.js") || normalized.endsWith("bridge-mcp");
}
