export function toInternalPosixPath(value: string): string {
  const normalized = normalizeSlashes(value);
  const wslMatch = normalized.match(/^\/\/wsl(?:\.localhost|\$)?\/[^/]+(\/.*)$/i);
  return trimTrailingSlash(wslMatch ? wslMatch[1] : normalized);
}

export function toFilesystemPath(value: string): string {
  return trimTrailingSlash(normalizeSlashes(value));
}

export function uniquePaths(values: Array<string | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)).map(toInternalPosixPath))];
}

function normalizeSlashes(value: string): string {
  return value.replaceAll("\\", "/");
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "") || "/";
}
