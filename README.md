# Agent Context Bridge

Local-first context bridge for coding agent sessions. V1 focused on Claude Code and Codex handoff packets. V2 extends that core into a multi-agent workbench with Gemini CLI, opencode, Cursor, and Aider adapters, event timeline/search, local registry packs, hook planning, project memory export, a small browser UI, and MCP tools.

V3 adds a local Agent Context Compatibility Protocol layer: protocol descriptors, agent/registry negotiation, a default-deny policy engine, hash-chained team ledger, encrypted local-directory sync bundles, and multi-agent collaboration sessions. It still does not claim native lossless resume between agents.

The project is Linux/WSL-first. In this workspace, run verification through the WSL conda environment:

```bash
node --test tests/**/*.test.ts
node node_modules/typescript/bin/tsc --noEmit
```

Do not use Windows Anaconda, Windows npm, or Windows global packages for this project.

## Commands

V1 commands remain available:

```bash
bridge detect
bridge list [--all] [--agent claude|codex|gemini|opencode|cursor|aider]
bridge open <agent>:<session-id> [--target claude|codex|gemini|opencode|cursor|aider]
bridge handoff --from <agent> --to <agent> [--latest|--session <id>]
bridge raw <agent>:<id> [--around <text>] [--tool <name>] [--since-compact]
bridge sync start|stop|status
bridge phase set <planning|implementation|verification|review> --owner <agent>
bridge doctor
```

V2 commands:

```bash
bridge agents list
bridge timeline [--agent <agent>] [--session <id>] [--op <canonical_op>] [--limit <n>]
bridge search <query> [--agent <agent>] [--op <canonical_op>] [--tool <name>] [--limit <n>]
bridge registry list [--available|--installed]
bridge registry validate --pack <pack>
bridge registry install <pack>
bridge hooks status [--agent <agent>]
bridge hooks plan --agent <agent>
bridge hooks install --agent <agent> --yes
bridge hooks uninstall --agent <agent> --yes
bridge memory export [--format markdown|json] [--output <path>]
bridge ui start [--host 127.0.0.1] [--port 0|<port>]
```

V3 commands:

```bash
bridge protocol inspect
bridge protocol negotiate --from <agent> --to <agent>
bridge registry negotiate --from <agent> --to <agent>
bridge policy show
bridge policy check <remote.push|remote.pull|native.write|raw.full|raw.excerpt|collab.turn> --agent <agent>
bridge team append --actor <id> --agent <agent> --summary <text> [--files a,b]
bridge team audit
bridge remote status
bridge remote push --to <dir> --key-env <ENV> [--agent <agent>] --yes
bridge remote pull --from <bundle> --key-env <ENV> [--agent <agent>] --yes
bridge collab start --agents codex,claude --mode single_driver [--owner <agent>] [--phase <phase>]
bridge collab status
bridge collab turn --owner <agent> --phase <phase> [--actor <agent>] [--summary <text>]
```

CC Switch integration commands:

```bash
bridge cc-switch manifest
bridge cc-switch sessions [--target <agent>]
bridge cc-switch handoff --session <agent>:<session-id> --target <agent>
```

The CC Switch integration is a low-coupling context handoff layer. It exports a local MCP install manifest and a session index that CC Switch can consume, but it does not write `~/.cc-switch/cc-switch.db` or mutate CC Switch settings. The handoff command writes a bridge packet under `.agent-bridge/packets/` and returns JSON with the continuation prompt and raw evidence refs.

To distribute this repository as a CC Switch installable enhancement:

1. Open `https://OWNER.github.io/agent-context-bridge/cc-switch/install.html`.
2. Confirm the repository slug `OWNER/agent-context-bridge`.
3. Confirm the target apps, usually `claude,codex`.
4. Use the generated Skill and MCP deep links in CC Switch.

The install pack files are:

```text
skills/agent-context-bridge/SKILL.md
mcp/cc-switch.mcp.json
cc-switch/install.html
cc-switch/README.md
```

The default MCP template uses `npx -y github:OWNER/agent-context-bridge bridge-mcp`, so users only need Node.js `>=24` and access to the public GitHub repository.

Agent aliases:

```text
claude, claude_code, codex, gemini, gemini_cli, opencode, cursor, aider
```

## MCP

MCP server entrypoint:

```bash
bridge-mcp
```

It exposes newline-delimited JSON-RPC stdio tools:

```text
bridge_list_sessions
bridge_open_session
bridge_get_handoff_packet
bridge_get_raw_excerpt
bridge_get_sync_status
bridge_append_ledger_event
bridge_list_agents
bridge_get_timeline
bridge_search_events
bridge_list_registry_packs
bridge_validate_registry_pack
bridge_get_hook_status
bridge_plan_hook_install
bridge_export_project_memory
bridge_get_protocol_descriptor
bridge_negotiate_protocol
bridge_negotiate_registry
bridge_check_policy
bridge_get_team_audit
bridge_get_remote_status
bridge_get_collab_status
bridge_cc_switch_manifest
bridge_cc_switch_sessions
bridge_cc_switch_handoff
```

MCP responses are concise by default and return raw refs rather than full transcripts. Raw transcript excerpts are only returned through `bridge_get_raw_excerpt`.

## Storage

Runtime state is project-local:

```text
.agent-bridge/
  config.json
  ledger.jsonl
  packets/
  raw/
  registry/
    default-mappings.json
    packs/
  cache/
  exports/
  ui/
  hooks/
  team-ledger.jsonl
  remote/
  collab/
    session.json
```

`bridge detect` initializes core storage and writes `registry/default-mappings.json`. Registry packs install under `.agent-bridge/registry/packs/`. Memory exports write to `.agent-bridge/exports/`.

Native agent history is not modified by default. Hook commands are guarded: status and plan are non-mutating, and install/uninstall require `--yes`. Current hook installation writes only project-local hook manifests under `.agent-bridge/hooks/`.

V3 keeps the same default-deny posture. Remote sync is disabled in policy by default, and push/pull require an explicitly enabled policy, a key environment variable, an explicit local directory or bundle path, and `--yes`. Encrypted bundles use Node built-in AES-256-GCM and do not store plaintext payloads. Native mutation remains disabled by default.

## V2 Features

- Agent registry and adapter registry for Claude Code, Codex, Gemini CLI, opencode, Cursor, and Aider.
- Conservative session parsers that preserve unknown records as narrative `assistant.message` events with raw refs.
- Timeline and search APIs over normalized events.
- Renderer registry for target-specific continuation prompts, plus Markdown fallback.
- Local registry marketplace packs: `core-v1`, `v2-gemini`, `v2-opencode`, `v2-cursor`, and `v2-aider`.
- Project memory export to Markdown or JSON without full raw transcript injection.
- Native Node HTTP browser UI backed by the same CLI/MCP services.

## V3 Features

- Protocol descriptor with version `3.0`, built-in agent descriptors, canonical event operation list, and V3 capability names.
- Agent negotiation reports shared canonical operations, mapped tools, unmapped gaps, and confidence.
- Registry negotiation supports V3 metadata through `registry_version` and `compatible_protocols` while keeping V1/V2 packs loadable.
- Policy engine controls `remote.push`, `remote.pull`, `native.write`, raw transcript exposure, and collaboration turns.
- Team ledger writes `.agent-bridge/team-ledger.jsonl` as a hash chain and detects tampering through `bridge team audit`.
- Remote sync writes encrypted `*.bundle.json` files only to an explicit local directory and reads them only with the correct key env.
- Collaboration state is stored under `.agent-bridge/collab/session.json` and tracks participants, mode, owner, phase, turns, and warnings.
- UI exposes V3 protocol, policy, team audit, remote status, and collaboration status through JSON endpoints and the workbench sidebar.
- CC Switch compatibility exports a local MCP manifest, CC Switch-style session index, and selected-session handoff entrypoint while leaving CC Switch's database untouched.

## Development

The package is TypeScript ESM on Node.js >=24. Dependencies are project-local. The primary verification commands in this WSL workspace are:

```bash
node --test tests/**/*.test.ts
node node_modules/typescript/bin/tsc --noEmit
```

Representative CLI checks:

```bash
node src/cli.ts agents list
node src/cli.ts timeline --limit 5
node src/cli.ts search test --limit 5
node src/cli.ts registry list --available
node src/cli.ts protocol inspect
node src/cli.ts protocol negotiate --from codex --to claude
node src/cli.ts registry negotiate --from codex --to claude
node src/cli.ts policy check remote.push --agent codex
node src/cli.ts team audit
node src/cli.ts remote status
node src/cli.ts collab status
node src/cli.ts hooks status
node src/cli.ts memory export --format markdown
node src/cli.ts doctor
```

The test suite covers config, project identity, session detection, Claude/Codex/V2 adapters, registry mapping and packs, V3 protocol negotiation, policy decisions, encrypted remote sync, team ledger audit, collaboration sessions, packet rendering, raw excerpts, ledger/sync behavior, timeline/search, hook manager, project memory export, UI server endpoints, CLI scenarios, MCP facade functions, and the MCP stdio JSON-RPC entrypoint.
