import { readdir, stat } from "node:fs/promises";
import path from "node:path";

export async function findJsonlFiles(roots: string[]): Promise<string[]> {
  return findFiles(roots, [".jsonl"]);
}

export async function findFiles(roots: string[], extensions: string[]): Promise<string[]> {
  const files: string[] = [];
  const normalizedExtensions = extensions.map((extension) => extension.toLowerCase());

  for (const root of roots) {
    if (!(await exists(root))) {
      continue;
    }
    files.push(...(await walk(root)));
  }

  return files.filter((file) => normalizedExtensions.includes(path.extname(file).toLowerCase())).sort();
}

export async function latestModifiedIso(file: string): Promise<string | undefined> {
  try {
    return (await stat(file)).mtime.toISOString();
  } catch {
    return undefined;
  }
}

export function sessionIdFromPath(file: string): string {
  return path.basename(file).replace(/\.[^.]+$/i, "");
}

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(fullPath)));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files;
}

async function exists(value: string): Promise<boolean> {
  try {
    await stat(value);
    return true;
  } catch {
    return false;
  }
}
