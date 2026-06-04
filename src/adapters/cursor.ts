import { createStructuredJsonlAdapter } from "./structuredJsonl.ts";
import type { CanonicalOp } from "../types.ts";

export const cursorAdapter = createStructuredJsonlAdapter({
  id: "cursor",
  displayName: "Cursor",
  classifyTool: classifyCursorTool,
});

function classifyCursorTool(toolName: string): CanonicalOp {
  const normalized = toolName.toLowerCase();
  if (normalized.includes("terminal") || normalized.includes("shell") || normalized.includes("run")) return "shell.exec";
  if (normalized.includes("read")) return "file.read";
  if (normalized.includes("grep") || normalized.includes("glob") || normalized.includes("search")) return "file.search";
  if (normalized.includes("edit") || normalized.includes("write") || normalized.includes("patch")) return "file.modify";
  if (normalized.includes("todo") || normalized.includes("plan")) return "task.plan";
  if (normalized.includes("mcp")) return "mcp.call";
  return "assistant.message";
}

