import type { BridgePacket, RenderInput } from "../packet.ts";
import type { StubResult } from "../stub.ts";
import type { AgentId, NormalizedEvent, ProjectIdentity } from "../types.ts";

export interface DetectedSession {
  source_agent: AgentId;
  id: string;
  title: string;
  native_path: string;
  last_active_at?: string;
  project_match: "exact" | "probable" | "unknown";
  confidence: number;
}

export interface DetectOptions {
  sessionRoots?: string[];
}

export interface AgentAdapter {
  id: AgentId;
  displayName: string;
  detectSessions(project: ProjectIdentity, options?: DetectOptions): Promise<DetectedSession[]>;
  parseSession(session: DetectedSession): Promise<NormalizedEvent[]>;
  renderPacket(input: Omit<RenderInput, "sourceAgent">): Promise<BridgePacket>;
  installHooks(project: ProjectIdentity): Promise<HookInstallResult>;
  createStub(packet: BridgePacket): Promise<StubResult>;
}

export interface HookInstallResult {
  agent: AgentId;
  installed: boolean;
  hook_coverage: "partial";
  fallback: "session_parser";
  events: Array<"SessionStart" | "PostToolUse" | "PreCompact" | "PostCompact" | "Stop">;
  explanation: string;
}
