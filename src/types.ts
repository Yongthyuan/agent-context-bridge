export type AgentId = "claude_code" | "codex" | "gemini_cli" | "opencode" | "cursor" | "aider";
export type TargetAgentId = AgentId | "markdown";

export type SessionRoots = {
  claude_code: string[];
  codex: string[];
} & Partial<Record<AgentId, string[]>>;

export interface ProjectIdentity {
  cwd: string;
  git_root?: string;
  git_remote_url?: string;
  canonical_path: string;
  workspace_hash: string;
  path_aliases?: string[];
}

export interface RawRef {
  agent: AgentId;
  session_id: string;
  path: string;
  line_start?: number;
  line_end?: number;
}

export type CanonicalOp =
  | "user.message"
  | "assistant.message"
  | "file.read"
  | "file.search"
  | "file.modify"
  | "shell.exec"
  | "task.plan"
  | "agent.delegate"
  | "mcp.call"
  | "browser.operate"
  | "context.compact"
  | "session.start"
  | "session.stop";

export interface NormalizedEvent {
  schema_version: "1.0";
  id: string;
  source_agent: AgentId;
  session_id: string;
  timestamp?: string;
  canonical_op: CanonicalOp;
  summary: string;
  raw_ref?: RawRef;
  metadata: Record<string, unknown>;
}

export interface CapabilityMapping {
  source_agent: AgentId;
  source_tool: string;
  canonical_op: CanonicalOp;
  target_agent: TargetAgentId;
  target_equivalent?: string;
  equivalence: "exact" | "semantic" | "narrative" | "unknown";
  replayable: "full" | "partial" | "no";
  risk: "low" | "medium" | "high";
  explanation: string;
}

export interface BridgeConfig {
  schema_version: "1.0";
  platform: "linux-wsl";
  native_stub_mode: boolean;
  context_mode: "summary+evidence";
  raw_max_chars: number;
  sync_mode: "single_driver";
  project_root: string;
  session_roots: SessionRoots;
  privacy: {
    local_only: boolean;
    redact_secrets: boolean;
  };
  feature_flags: {
    browser_ui: boolean;
    registry_marketplace: boolean;
    hook_manager: boolean;
    project_memory_export: boolean;
    native_stub: boolean;
    remote_sync: boolean;
    llm_summary: boolean;
  };
  policy: BridgePolicy;
}

export type PolicyAction = "remote.push" | "remote.pull" | "native.write" | "raw.full" | "raw.excerpt" | "collab.turn";

export interface BridgePolicy {
  schema_version: "3.0";
  remote_sync: {
    enabled: boolean;
    allowed_agents: AgentId[];
  };
  native_mutation: {
    enabled: boolean;
    allowed_agents: AgentId[];
  };
  raw_access: {
    allow_full_raw: boolean;
    max_chars: number;
  };
  collaboration: {
    allowed_agents: AgentId[];
    require_owner_for_turns: boolean;
  };
}
