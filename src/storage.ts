import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { defaultBridgeConfig } from "./config.ts";
import { toInternalPosixPath } from "./paths.ts";
import { defaultMappings } from "./registry.ts";

export interface EnsureBridgeStorageOptions {
  homeDir?: string;
}

export async function ensureBridgeStorage(projectRoot: string, _options: EnsureBridgeStorageOptions = {}): Promise<void> {
  const bridgeDir = path.join(projectRoot, ".agent-bridge");
  const directories = [
    bridgeDir,
    path.join(bridgeDir, "packets"),
    path.join(bridgeDir, "raw"),
    path.join(bridgeDir, "registry"),
    path.join(bridgeDir, "registry", "packs"),
    path.join(bridgeDir, "cache"),
    path.join(bridgeDir, "exports"),
    path.join(bridgeDir, "ui"),
    path.join(bridgeDir, "team"),
    path.join(bridgeDir, "remote"),
    path.join(bridgeDir, "collab"),
  ];

  for (const directory of directories) {
    await mkdir(directory, { recursive: true });
  }

  const config = defaultBridgeConfig(toInternalPosixPath(projectRoot));
  const configPath = path.join(bridgeDir, "config.json");
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, { encoding: "utf8", flag: "wx" }).catch(
    async (error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
      await normalizeExistingConfigProjectRoot(configPath);
    },
  );

  await writeFile(
    path.join(bridgeDir, "registry", "default-mappings.json"),
    `${JSON.stringify({ schema_version: "1.0", mappings: defaultMappings() }, null, 2)}\n`,
    { encoding: "utf8", flag: "wx" },
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
}

async function normalizeExistingConfigProjectRoot(configPath: string): Promise<void> {
  const parsed = JSON.parse(await readFile(configPath, "utf8")) as { project_root?: string };
  if (typeof parsed.project_root !== "string") {
    return;
  }

  const normalized = toInternalPosixPath(parsed.project_root);
  if (normalized === parsed.project_root) {
    return;
  }

  parsed.project_root = normalized;
  await writeFile(configPath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
}
