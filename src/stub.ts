import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { BridgeConfig, AgentId } from "./types.ts";

export interface NativeStubInput {
  targetAgent: AgentId;
  title: string;
  body: string;
}

export interface StubResult {
  created: boolean;
  warning: string;
  path?: string;
}

export async function createNativeStub(config: BridgeConfig, _input: NativeStubInput): Promise<StubResult> {
  if (!config.native_stub_mode) {
    throw new Error("Native stub mode is disabled; refusing to write Claude/Codex native history.");
  }

  const directory = path.join(config.project_root, ".agent-bridge", "stubs", _input.targetAgent);
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, `${slugify(_input.title)}.md`);
  const warning = "This is an imported context packet stub; it never claims native resume equivalence.";
  await writeFile(
    file,
    [`# ${_input.title}`, "", "Imported context packet.", "", `Warning: ${warning}`, "", _input.body, ""].join("\n"),
    "utf8",
  );

  return {
    created: true,
    warning,
    path: file,
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
