import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

test("package metadata can be installed from a public GitHub repository", async () => {
  const packageJson = JSON.parse(await readFile("package.json", "utf8")) as {
    private?: boolean;
    author?: string;
    bin?: Record<string, string>;
    files?: string[];
    engines?: { node?: string };
    homepage?: string;
    repository?: { url?: string };
  };

  assert.notEqual(packageJson.private, true);
  assert.equal(packageJson.author, "Yongthyuan");
  assert.equal(packageJson.homepage, "https://yongthyuan.github.io/agent-context-bridge/");
  assert.equal(packageJson.repository?.url, "git+https://github.com/Yongthyuan/agent-context-bridge.git");
  assert.equal(packageJson.bin?.bridge, "./src/cli.ts");
  assert.equal(packageJson.bin?.["bridge-mcp"], "./src/mcpServer.ts");
  assert.equal(packageJson.engines?.node, ">=24");
  assert.ok(packageJson.files?.includes("src"));
  assert.ok(packageJson.files?.includes("skills"));
  assert.ok(packageJson.files?.includes("mcp"));
  assert.ok(packageJson.files?.includes("cc-switch"));
  assert.ok(packageJson.files?.includes("LICENSE"));
  assert.ok(packageJson.files?.includes("CHANGELOG.md"));
  assert.ok(packageJson.files?.includes("CODE_OF_CONDUCT.md"));
  assert.ok(packageJson.files?.includes("CONTRIBUTING.md"));
  assert.ok(packageJson.files?.includes("ROADMAP.md"));
  assert.ok(packageJson.files?.includes("SECURITY.md"));
  assert.ok(packageJson.files?.includes("SUPPORT.md"));
  assert.ok(packageJson.files?.includes(".editorconfig"));
  assert.ok(packageJson.files?.includes("docs"));
});

test("cc-switch install pack includes skill, mcp template, deeplink page, and usage docs", async () => {
  const skill = await readFile(path.join("skills", "agent-context-bridge", "SKILL.md"), "utf8");
  const mcpConfig = JSON.parse(await readFile(path.join("mcp", "cc-switch.mcp.json"), "utf8")) as {
    mcpServers: {
      "agent-context-bridge": {
        command: string;
        args: string[];
        env: Record<string, string>;
      };
    };
  };
  const installPage = await readFile(path.join("cc-switch", "install.html"), "utf8");
  const installDocs = await readFile(path.join("cc-switch", "README.md"), "utf8");

  assert.match(skill, /bridge_cc_switch_sessions/);
  assert.match(skill, /bridge_cc_switch_handoff/);
  assert.equal(mcpConfig.mcpServers["agent-context-bridge"].command, "npx");
  assert.ok(mcpConfig.mcpServers["agent-context-bridge"].args.includes("bridge-mcp"));
  assert.deepEqual(mcpConfig.mcpServers["agent-context-bridge"].env, {});
  assert.match(installPage, /resource=skill/);
  assert.match(installPage, /resource=mcp/);
  assert.match(installPage, /github:/);
  assert.match(installPage, /Yongthyuan Edition/);
  assert.match(installDocs, /ccswitch:\/\/v1\/import/);
  assert.match(installDocs, /Yongthyuan\/agent-context-bridge/);
  assert.match(skill, /@Yongthyuan/);
});
