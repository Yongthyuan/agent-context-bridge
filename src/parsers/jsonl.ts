import { readFile } from "node:fs/promises";

export interface JsonlRecord {
  line: number;
  raw: string;
  value: Record<string, unknown>;
  parse_error?: string;
}

export async function readJsonl(path: string): Promise<JsonlRecord[]> {
  const contents = await readFile(path, "utf8");
  const records: JsonlRecord[] = [];
  const lines = contents.split(/\r?\n/);

  for (const [index, line] of lines.entries()) {
    if (!line.trim()) {
      continue;
    }

    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      records.push({ line: index + 1, raw: line, value: parsed });
    } catch (error) {
      records.push({
        line: index + 1,
        raw: line,
        value: { type: "bridge.parse_error" },
        parse_error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return records;
}
