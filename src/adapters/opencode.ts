import { createStructuredJsonlAdapter } from "./structuredJsonl.ts";
import type { CanonicalOp } from "../types.ts";

export const opencodeAdapter = createStructuredJsonlAdapter({
  id: "opencode",
  displayName: "opencode",
  classifyTool: classifyOpencodeTool,
});

function classifyOpencodeTool(toolName: string): CanonicalOp {
  const normalized = toolName.toLowerCase();
  if (["shell", "bash", "run", "exec"].includes(normalized)) return "shell.exec";
  if (normalized.includes("read")) return "file.read";
  if (normalized.includes("grep") || normalized.includes("glob") || normalized.includes("search")) return "file.search";
  if (normalized.includes("edit") || normalized.includes("write") || normalized.includes("patch")) return "file.modify";
  if (normalized.includes("todo") || normalized.includes("plan")) return "task.plan";
  if (normalized.includes("mcp")) return "mcp.call";
  return "assistant.message";
}

