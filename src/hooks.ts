import type { HookInstallResult } from "./adapters/types.ts";
import type { AgentId, ProjectIdentity } from "./types.ts";

export async function installHookFallback(agent: AgentId, _project: ProjectIdentity): Promise<HookInstallResult> {
  return {
    agent,
    installed: false,
    hook_coverage: "partial",
    fallback: "session_parser",
    events: ["SessionStart", "PostToolUse", "PreCompact", "PostCompact", "Stop"],
    explanation: "Native hook installation is not enabled in V1 runtime; session parser fallback is active.",
  };
}
