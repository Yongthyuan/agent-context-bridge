import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { builtInAgentDefinitions } from "../agents/agentRegistry.ts";
import { getCollabStatus } from "../collab/session.ts";
import { loadBridgeConfig } from "../config.ts";
import { loadNormalizedEvents } from "../events/eventRepository.ts";
import { searchEvents } from "../events/search.ts";
import { buildTimeline } from "../events/timeline.ts";
import { evaluatePolicy } from "../policy/engine.ts";
import { buildProtocolDescriptor } from "../protocol/schema.ts";
import { remoteStatus } from "../remote/sync.ts";
import { listBuiltInRegistryPacks } from "../registry/marketplace.ts";
import { agentFromAlias, detectSessions, type BridgeServiceContext } from "../service.ts";
import { getSyncStatus } from "../sync.ts";
import { auditTeamLedger } from "../team/ledger.ts";
import type { AgentId, CanonicalOp, PolicyAction } from "../types.ts";

export interface UiServerOptions {
  host?: string;
  port?: number;
}

export interface UiServerHandle {
  server: Server;
  url: string;
  close(): Promise<void>;
}

const ASSET_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "assets");

export async function startUiServer(context: BridgeServiceContext, options: UiServerOptions = {}): Promise<UiServerHandle> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 0;
  const server = createServer((request, response) => {
    void handleRequest(context, request, response);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return {
    server,
    url: `http://${host}:${actualPort}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function handleRequest(context: BridgeServiceContext, request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "method not allowed" });
      return;
    }

    if (url.pathname === "/") {
      await sendAsset(response, "index.html", "text/html; charset=utf-8");
      return;
    }

    if (url.pathname === "/assets/app.js") {
      await sendAsset(response, "app.js", "text/javascript; charset=utf-8");
      return;
    }

    if (url.pathname === "/assets/styles.css") {
      await sendAsset(response, "styles.css", "text/css; charset=utf-8");
      return;
    }

    if (url.pathname === "/api/agents") {
      sendJson(response, 200, { agents: builtInAgentDefinitions() });
      return;
    }

    if (url.pathname === "/api/sessions") {
      sendJson(response, 200, { sessions: await detectSessions(context) });
      return;
    }

    if (url.pathname === "/api/timeline") {
      const agent = queryAgent(url);
      const events = await loadNormalizedEvents(context, { agent, sessionId: queryValue(url, "session") });
      sendJson(response, 200, {
        timeline: buildTimeline(events, {
          agent,
          sessionId: queryValue(url, "session"),
          op: queryValue(url, "op") as CanonicalOp | undefined,
          limit: queryNumber(url, "limit"),
        }),
      });
      return;
    }

    if (url.pathname === "/api/search") {
      const agent = queryAgent(url);
      const query = queryValue(url, "q") ?? "";
      const events = await loadNormalizedEvents(context, { agent });
      sendJson(response, 200, {
        results: searchEvents(events, {
          query,
          agent,
          op: queryValue(url, "op") as CanonicalOp | undefined,
          tool: queryValue(url, "tool"),
          limit: queryNumber(url, "limit"),
        }),
      });
      return;
    }

    if (url.pathname === "/api/sync/status") {
      sendJson(response, 200, await getSyncStatus(context.projectRoot));
      return;
    }

    if (url.pathname === "/api/registry/packs") {
      sendJson(response, 200, { packs: listBuiltInRegistryPacks() });
      return;
    }

    if (url.pathname === "/api/protocol") {
      sendJson(response, 200, buildProtocolDescriptor());
      return;
    }

    if (url.pathname === "/api/policy/check") {
      const config = await loadBridgeConfig({ projectRoot: context.projectRoot });
      sendJson(response, 200, evaluatePolicy(config.policy, {
        action: (queryValue(url, "action") ?? "remote.push") as PolicyAction,
        agent: agentFromAlias(queryValue(url, "agent") ?? "codex"),
        rawChars: queryNumber(url, "rawChars"),
      }));
      return;
    }

    if (url.pathname === "/api/team/audit") {
      sendJson(response, 200, await auditTeamLedger(context.projectRoot));
      return;
    }

    if (url.pathname === "/api/remote/status") {
      const config = await loadBridgeConfig({ projectRoot: context.projectRoot });
      sendJson(response, 200, await remoteStatus(context.projectRoot, config.policy));
      return;
    }

    if (url.pathname === "/api/collab/status") {
      sendJson(response, 200, await getCollabStatus(context.projectRoot));
      return;
    }

    sendJson(response, 404, { error: "not found" });
  } catch (error) {
    sendJson(response, 500, { error: error instanceof Error ? error.message : String(error) });
  }
}

async function sendAsset(response: ServerResponse, file: string, contentType: string): Promise<void> {
  const body = await readFile(path.join(ASSET_DIR, file), "utf8");
  response.writeHead(200, { "content-type": contentType });
  response.end(body);
}

function sendJson(response: ServerResponse, statusCode: number, value: unknown): void {
  response.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  response.end(`${JSON.stringify(value, null, 2)}\n`);
}

function queryValue(url: URL, name: string): string | undefined {
  const value = url.searchParams.get(name);
  return value && value.trim() ? value : undefined;
}

function queryNumber(url: URL, name: string): number | undefined {
  const value = queryValue(url, name);
  return value ? Number(value) : undefined;
}

function queryAgent(url: URL): AgentId | undefined {
  const value = queryValue(url, "agent");
  return value as AgentId | undefined;
}
