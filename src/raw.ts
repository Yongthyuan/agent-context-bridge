import { readJsonl } from "./parsers/jsonl.ts";
import type { AgentId, CanonicalOp } from "./types.ts";

export interface RawExcerptOptions {
  agent: AgentId;
  sessionId: string;
  nativePath: string;
  around?: string;
  tool?: string;
  sinceCompact?: boolean;
  maxChars: number;
}

export async function getRawExcerpt(options: RawExcerptOptions): Promise<string> {
  const records = await readJsonl(options.nativePath);
  const selected = selectRecords(records, options);
  const lines = [
    `# Raw Evidence: ${options.agent}:${options.sessionId}`,
    "",
    ...selected.map((record) => {
      const annotation = annotationForRecord(options.agent, record.value);
      return `- line ${record.line}${annotation ? ` (${annotation})` : ""}: \`${record.raw}\``;
    }),
  ];

  return boundMarkdown(lines.join("\n"), options.maxChars);
}

function selectRecords(records: Awaited<ReturnType<typeof readJsonl>>, options: RawExcerptOptions) {
  if (options.sinceCompact) {
    const compactIndex = findLastIndex(records, (record) => isCompactRecord(record.value));
    return compactIndex >= 0 ? records.slice(compactIndex) : [];
  }

  if (options.tool) {
    return records.filter((record) => toolNameForRecord(record.value)?.toLowerCase() === options.tool?.toLowerCase());
  }

  if (options.around) {
    const query = options.around.toLowerCase();
    return records.filter((record) => record.raw.toLowerCase().includes(query));
  }

  return records;
}

function annotationForRecord(agent: AgentId, value: Record<string, unknown>): string | undefined {
  const toolName = toolNameForRecord(value);
  if (!toolName) return undefined;
  return `tool: ${toolName}; canonical: ${canonicalForTool(agent, toolName)}`;
}

function toolNameForRecord(value: Record<string, unknown>): string | undefined {
  const message = asRecord(value.message);
  const content = message?.content;
  if (Array.isArray(content)) {
    for (const part of content) {
      const record = asRecord(part);
      if (record?.type === "tool_use" && typeof record.name === "string") {
        return record.name;
      }
    }
  }

  const payload = asRecord(value.payload) ?? value;
  if (payload.type === "function_call" && typeof payload.name === "string") {
    return payload.name;
  }

  return undefined;
}

function canonicalForTool(agent: AgentId, toolName: string): CanonicalOp {
  if (agent === "claude_code") {
    if (toolName === "Bash") return "shell.exec";
    if (toolName === "Read") return "file.read";
    if (toolName === "Grep" || toolName === "Glob") return "file.search";
    if (toolName === "Edit" || toolName === "MultiEdit" || toolName === "Write") return "file.modify";
    if (toolName === "TodoWrite") return "task.plan";
    if (toolName === "Task") return "agent.delegate";
    if (toolName.startsWith("mcp__") || toolName.toLowerCase().includes("mcp")) return "mcp.call";
    return "assistant.message";
  }

  if (toolName === "exec_command" || toolName === "shell") return "shell.exec";
  if (toolName === "apply_patch") return "file.modify";
  if (toolName === "update_plan") return "task.plan";
  if (toolName.startsWith("mcp_") || toolName.toLowerCase().includes("mcp")) return "mcp.call";
  return "assistant.message";
}

function isCompactRecord(value: Record<string, unknown>): boolean {
  const type = typeof value.type === "string" ? value.type : undefined;
  if (type === "compact" || type === "context_compact") return true;
  if (typeof value.summary === "string" && value.summary.toLowerCase().includes("compact")) return true;

  const payload = asRecord(value.payload);
  return payload?.type === "context_compact" || payload?.type === "compact";
}

function boundMarkdown(markdown: string, maxChars: number): string {
  if (markdown.length <= maxChars) return markdown;
  return markdown.slice(0, Math.max(0, maxChars - 18)) + "\n...[truncated]";
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean): number {
  for (let index = items.length - 1; index >= 0; index--) {
    if (predicate(items[index])) return index;
  }
  return -1;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}
