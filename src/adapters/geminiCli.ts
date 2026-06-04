import { createStructuredJsonlAdapter } from "./structuredJsonl.ts";
import type { CanonicalOp } from "../types.ts";

export const geminiCliAdapter = createStructuredJsonlAdapter({
  id: "gemini_cli",
  displayName: "Gemini CLI",
  classifyTool: classifyGeminiTool,
});

function classifyGeminiTool(toolName: string): CanonicalOp {
  const normalized = toolName.toLowerCase();
  if (["run_shell_command", "shell", "bash"].includes(normalized)) return "shell.exec";
  if (normalized.includes("read")) return "file.read";
  if (normalized.includes("grep") || normalized.includes("glob") || normalized.includes("search")) return "file.search";
  if (normalized.includes("edit") || normalized.includes("write") || normalized.includes("patch")) return "file.modify";
  if (normalized.includes("todo") || normalized.includes("plan")) return "task.plan";
  if (normalized.includes("mcp")) return "mcp.call";
  if (normalized.includes("browser")) return "browser.operate";
  return "assistant.message";
}

