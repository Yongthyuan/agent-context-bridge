import { CANONICAL_OPS, PROTOCOL_VERSION } from "./schema.ts";
import type { CapabilityRegistry } from "../registry.ts";
import type { CapabilityMapping, AgentId, CanonicalOp } from "../types.ts";

export interface AgentNegotiationInput {
  sourceAgent: AgentId;
  targetAgent: AgentId;
  registry: CapabilityRegistry;
}

export interface NegotiationGap {
  source_tool: string;
  canonical_op: CanonicalOp;
  reason: string;
}

export interface AgentNegotiationReport {
  protocol_version: typeof PROTOCOL_VERSION;
  source_agent: AgentId;
  target_agent: AgentId;
  shared_canonical_ops: CanonicalOp[];
  registry_mappings: CapabilityMapping[];
  gaps: NegotiationGap[];
  confidence: number;
}

const REPRESENTATIVE_TOOLS: Partial<Record<AgentId, string[]>> = {
  claude_code: ["Bash", "Read", "Grep", "Glob", "Edit", "MultiEdit", "Write", "TodoWrite", "Task", "MCP call"],
  codex: ["exec_command", "shell", "apply_patch", "update_plan", "mcp.call"],
  gemini_cli: ["run_shell_command", "read_file", "search", "edit", "mcp.call"],
  opencode: ["shell", "grep", "edit", "mcp.call"],
  cursor: ["terminal", "read_file", "edit_file", "mcp.call"],
  aider: ["shell", "read", "edit", "mcp.call"],
};

const TOOL_OPS: Record<string, CanonicalOp> = {
  Bash: "shell.exec",
  Read: "file.read",
  Grep: "file.search",
  Glob: "file.search",
  Edit: "file.modify",
  MultiEdit: "file.modify",
  Write: "file.modify",
  TodoWrite: "task.plan",
  Task: "agent.delegate",
  "MCP call": "mcp.call",
  exec_command: "shell.exec",
  shell: "shell.exec",
  apply_patch: "file.modify",
  update_plan: "task.plan",
  "mcp.call": "mcp.call",
  run_shell_command: "shell.exec",
  read_file: "file.read",
  search: "file.search",
  edit: "file.modify",
  grep: "file.search",
  terminal: "shell.exec",
  edit_file: "file.modify",
  read: "file.read",
};

export function negotiateAgents(input: AgentNegotiationInput): AgentNegotiationReport {
  const tools = REPRESENTATIVE_TOOLS[input.sourceAgent] ?? [];
  const report = input.registry.reportForTools(input.sourceAgent, input.targetAgent, tools);
  const mapped = report.mapped;
  const gaps = report.unmapped.map((mapping) => ({
    source_tool: mapping.source_tool,
    canonical_op: TOOL_OPS[mapping.source_tool] ?? mapping.canonical_op,
    reason: mapping.explanation,
  }));
  const mappedOps = mapped.map((mapping) => mapping.canonical_op);
  const gapOps = gaps.map((gap) => gap.canonical_op);
  const sharedOps = CANONICAL_OPS.filter((operation) => mappedOps.includes(operation) || gapOps.includes(operation));
  const confidence = tools.length === 0 ? 0 : Number((mapped.length / tools.length).toFixed(2));

  return {
    protocol_version: PROTOCOL_VERSION,
    source_agent: input.sourceAgent,
    target_agent: input.targetAgent,
    shared_canonical_ops: sharedOps,
    registry_mappings: mapped,
    gaps,
    confidence,
  };
}
