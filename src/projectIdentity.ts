import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

import { toFilesystemPath, toInternalPosixPath, uniquePaths } from "./paths.ts";
import type { ProjectIdentity } from "./types.ts";

export async function resolveProjectIdentity(cwd: string): Promise<ProjectIdentity> {
  const canonicalPath = await canonicalize(cwd);
  const gitRoot = await findGitRoot(canonicalPath);
  const remoteUrl = gitRoot ? await readGitRemoteUrl(gitRoot) : undefined;
  const internalCanonicalPath = toInternalPosixPath(canonicalPath);
  const internalGitRoot = gitRoot ? toInternalPosixPath(gitRoot) : undefined;
  const hashInput = `${internalCanonicalPath}\n${remoteUrl ?? ""}`;

  return {
    cwd: internalCanonicalPath,
    git_root: internalGitRoot,
    git_remote_url: remoteUrl,
    canonical_path: internalCanonicalPath,
    workspace_hash: createHash("sha256").update(hashInput).digest("hex").slice(0, 16),
    path_aliases: uniquePaths([cwd, canonicalPath, internalCanonicalPath, gitRoot, internalGitRoot]),
  };
}

async function canonicalize(value: string): Promise<string> {
  try {
    return toFilesystemPath(await realpath(value));
  } catch {
    return toFilesystemPath(path.resolve(value));
  }
}

async function findGitRoot(start: string): Promise<string | undefined> {
  let current = start;

  while (true) {
    if (await isDirectory(path.join(current, ".git"))) {
      return current;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

async function isDirectory(value: string): Promise<boolean> {
  try {
    return (await stat(value)).isDirectory();
  } catch {
    return false;
  }
}

async function readGitRemoteUrl(gitRoot: string): Promise<string | undefined> {
  const config = await readFile(path.join(gitRoot, ".git", "config"), "utf8").catch(() => "");
  const lines = config.split(/\r?\n/);
  let inOrigin = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[remote ")) {
      inOrigin = trimmed === '[remote "origin"]';
      continue;
    }

    if (inOrigin && trimmed.startsWith("url =")) {
      return trimmed.slice("url =".length).trim();
    }
  }

  return undefined;
}
