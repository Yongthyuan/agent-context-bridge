# CC Switch Install Pack

Yongthyuan Edition: this install pack is published and watermarked by `@Yongthyuan`.

This directory packages Agent Context Bridge as a CC Switch installable enhancement. It does not modify CC Switch internals and does not write `~/.cc-switch/cc-switch.db`.

## What It Installs

- A Claude Skill repository path: `skills/agent-context-bridge`
- An MCP server template: `mcp/cc-switch.mcp.json`
- A local deep link generator: `cc-switch/install.html`

## Install From GitHub

This repository is published as `Yongthyuan/agent-context-bridge`.

Open the installer page:

```text
https://yongthyuan.github.io/agent-context-bridge/cc-switch/install.html
```

Skill import deep link:

```text
ccswitch://v1/import?resource=skill&repo=Yongthyuan/agent-context-bridge&branch=main&skills_path=skills&directory=agent-context-bridge
```

MCP import deep links require a Base64 JSON config. Open `cc-switch/install.html`, enter your repository slug, and copy the generated MCP import link.

The generated MCP config has this shape:

```json
{
  "mcpServers": {
    "agent-context-bridge": {
      "command": "npx",
      "args": [
        "-y",
        "github:Yongthyuan/agent-context-bridge",
        "bridge-mcp"
      ],
      "env": {}
    }
  }
}
```

## Runtime Requirements

- Node.js `>=24` on the machine running CC Switch.
- CC Switch MCP server import enabled for the target apps, usually Claude and Codex.
- Native agent session files available on the same machine.

## Usage

Once the Skill and MCP server are enabled in CC Switch, ask the active agent to continue a previous CC Switch-managed session. The skill will prefer these MCP tools:

- `bridge_cc_switch_sessions`
- `bridge_cc_switch_handoff`
- `bridge_get_handoff_packet`
- `bridge_get_raw_excerpt`

The bridge writes generated handoff packets under `.agent-bridge/packets/` in the current project and returns concise continuation prompts with raw evidence refs.
