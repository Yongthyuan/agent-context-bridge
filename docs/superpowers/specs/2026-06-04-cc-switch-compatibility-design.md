# CC Switch Compatibility Design

## Purpose

Reposition Agent Context Bridge as a local context-continuity layer that can be installed from CC Switch instead of competing with it as another standalone plugin. CC Switch remains the app that manages providers, MCP, prompts, skills, and session browsing. This project supplies structured cross-agent handoff packets, policy checks, and evidence-linked continuation prompts.

## Scope

The first integration is deliberately low-coupling:

- Export a CC Switch-facing install manifest for the bridge MCP server.
- Export a CC Switch-facing session index derived from the bridge's existing adapters.
- Provide a CC Switch-specific handoff entrypoint that turns a selected session into a target-agent continuation packet.
- Avoid writing to `~/.cc-switch/cc-switch.db` or mutating CC Switch config files.

Out of scope for this iteration:

- Forking CC Switch.
- Direct SQLite schema integration.
- One-click terminal launch from CC Switch.
- Cloud sync or shared remote state.

## Architecture

Add `src/integrations/ccSwitch.ts` as a boundary module. It depends on the existing service layer (`detectSessions`, `createHandoffPacket`, agent aliases) and maps bridge-native sessions to CC Switch-style metadata:

- `providerId`
- `sessionId`
- `projectDir`
- `summary`
- `sourcePath`
- `resumeCommand`
- `handoffCommand`

The CLI exposes this as `bridge cc-switch manifest`, `bridge cc-switch sessions`, and `bridge cc-switch handoff`. The MCP server exposes matching tools so CC Switch can install and call the bridge as a managed MCP server.

## Data Flow

1. CC Switch discovers the bridge manifest or the user installs the MCP server manually.
2. CC Switch calls `bridge_cc_switch_sessions` or runs `bridge cc-switch sessions`.
3. The bridge scans existing local sessions through current adapters.
4. The bridge returns local-only session metadata and handoff commands.
5. When a user chooses to continue in another agent, CC Switch calls `bridge_cc_switch_handoff` or runs `bridge cc-switch handoff`.
6. The bridge writes a packet under `.agent-bridge/packets/` and returns the continuation prompt and raw evidence refs.

## Security

The integration is read-only with respect to CC Switch. It does not write the CC Switch database, settings, backups, or skills directories. Session content remains local. Handoff outputs use existing bridge packet behavior and preserve bounded raw evidence references rather than injecting full transcripts.

## Testing

Tests cover:

- Manifest shape and security claims.
- Session index mapping from existing Claude and Codex fixtures.
- CLI JSON output for manifest and sessions.
- MCP tool listing and CC Switch session calls.

