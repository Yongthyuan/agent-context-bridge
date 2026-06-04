# Agent Context Bridge V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the V1 Claude Code/Codex bridge into a V2 multi-agent context workbench with additional adapters, event timeline/search, local registry packs, hook management, browser UI, and project memory export.

**Architecture:** Keep V1's adapter-driven core, but replace fixed two-agent assumptions with a data-backed agent registry and renderer registry. All V2 surfaces consume the same normalized event/query services: CLI, MCP, local browser UI, registry marketplace, hook manager, and export commands. Runtime state remains project-local under `.agent-bridge/`; all implementation and verification must run inside WSL through `<node-runtime>`.

**Tech Stack:** TypeScript ESM on Node.js >=24, Node test runner, existing local dependencies only unless the user explicitly approves more. The browser UI should use native Node HTTP plus static HTML/CSS/JS to avoid adding a frontend build chain.

---

## Scope

V2 includes these deliverables:

- Additional adapters for `gemini_cli`, `opencode`, `cursor`, and `aider`.
- Configurable agent registry so future adapters do not require rewriting service/CLI/MCP dispatch.
- Timeline and search services over normalized events.
- Local browser UI for sessions, timeline, search, packets, raw evidence, sync status, registry, hooks, and exports.
- Local registry marketplace for mapping packs, with validation and project-local installation.
- Hook manager with dry-run/status support and explicit install/uninstall commands.
- Project memory export to Markdown and JSON.
- MCP tools for V2 timeline/search/registry/hooks/export surfaces.

V2 does not promise native lossless resume, remote sync, team audit, policy engine, or registry marketplace networking. Those remain V3 or later.

## Hard Constraints

- Do not use Windows Anaconda, Windows npm, or Windows global packages.
- Do not install or update environments unless the user explicitly approves.
- Run commands through WSL, using `...`.
- Do not write to native agent history stores by default.
- Native hook installation must be explicit and reversible; status/dry-run must be available first.
- Keep raw transcript output bounded; default views use summaries and raw refs.
- Preserve V1 commands and MCP tools as backward compatible aliases.

## Current V1 Baseline

Existing files:

- Core types/config/identity/paths: `src/types.ts`, `src/config.ts`, `src/projectIdentity.ts`, `src/paths.ts`
- Adapters/parsers: `src/adapters/*.ts`, `src/parsers/jsonl.ts`
- Registry/render/raw/ledger/sync/hooks: `src/registry.ts`, `src/packet.ts`, `src/raw.ts`, `src/ledger.ts`, `src/sync.ts`, `src/hooks.ts`
- Entrypoints: `src/cli.ts`, `src/mcp.ts`, `src/mcpServer.ts`, `src/service.ts`
- Tests: `tests/unit/*.test.ts`, `tests/scenario/*.test.ts`

Current verification command:

```bash
node --test tests/**/*.test.ts
node node_modules/typescript/bin/tsc --noEmit
```

---

## Design Choices

### Recommended Approach: V2 Core First, Feature Surfaces Second

Build a generalized V2 core first: agent definitions, adapter registry, session repository, event query service, renderer registry, and registry validation. Then add adapters and surfaces on top. This keeps the extra adapters, UI, MCP, and exports from each inventing their own discovery/query logic.

Trade-off: more upfront refactoring than a feature-by-feature patch, but it avoids V2 becoming four separate code paths.

### Alternative: Add Adapters First

Add Gemini/opencode/Cursor/Aider directly into the current hard-coded `ADAPTERS` map and expand the union type. This is faster for one or two adapters.

Trade-off: it repeats V1's fixed-agent shape and makes UI/MCP/marketplace harder to extend.

### Alternative: UI First

Build browser UI over the current V1 service, then expand the backend underneath.

Trade-off: fast demo value, but the UI would need rework once V2 agent and query models land.

Decision: use the recommended approach.

---

## V2 Target File Structure

Create:

- `src/agents/agentRegistry.ts` - built-in agent definitions, aliases, display names, default session roots, capabilities.
- `src/agents/adapterRegistry.ts` - adapter lookup, alias resolution, target/source validation.
- `src/adapters/geminiCli.ts` - Gemini CLI detector/parser/renderer adapter.
- `src/adapters/opencode.ts` - opencode detector/parser/renderer adapter.
- `src/adapters/cursor.ts` - Cursor detector/parser/renderer adapter.
- `src/adapters/aider.ts` - Aider detector/parser/renderer adapter.
- `src/adapters/markdown.ts` - shared Markdown/log parser helpers.
- `src/adapters/sqlite.ts` - optional SQLite raw provider abstraction; skip live SQLite parsing if no standard local fixture exists.
- `src/events/eventRepository.ts` - loads sessions through adapters and returns normalized events.
- `src/events/timeline.ts` - timeline grouping, filtering, compaction boundaries.
- `src/events/search.ts` - bounded search with raw refs and canonical op/tool filters.
- `src/renderers/rendererRegistry.ts` - target-specific packet renderer lookup.
- `src/renderers/markdownRenderer.ts` - raw Markdown/timeline rendering.
- `src/registry/marketplace.ts` - built-in/local mapping packs, validation, installation into `.agent-bridge/registry/`.
- `src/hooks/manager.ts` - hook status, dry-run plans, install/uninstall guardrails.
- `src/export/projectMemory.ts` - Markdown/JSON project memory export.
- `src/ui/server.ts` - native Node HTTP server and JSON endpoints.
- `src/ui/assets/index.html`
- `src/ui/assets/app.js`
- `src/ui/assets/styles.css`
- `tests/fixtures/gemini-session.*`
- `tests/fixtures/opencode-session.*`
- `tests/fixtures/cursor-session.*`
- `tests/fixtures/aider-session.*`

Modify:

- `src/types.ts` - broaden agent IDs safely, add V2 schema-compatible metadata types.
- `src/config.ts` - add V2 session roots and feature flags while preserving V1 config compatibility.
- `src/service.ts` - use adapter registry and event repository instead of fixed `ADAPTERS`.
- `src/cli.ts` - add V2 CLI commands.
- `src/mcp.ts` and `src/mcpServer.ts` - add V2 tools.
- `src/packet.ts` - delegate target-specific prompt sections through renderer registry.
- `src/storage.ts` - initialize V2 dirs: `.agent-bridge/exports`, `.agent-bridge/ui`, `.agent-bridge/registry/packs`.
- `README.md` - document V2 commands and constraints.

Do not modify:

- Native Claude/Codex/Gemini/opencode/Cursor/Aider history stores unless the user explicitly runs a hook install/stub command.

---

## CLI V2 Target

Keep all V1 commands. Add:

```bash
bridge agents list
bridge timeline [--agent <id>] [--session <id>] [--op <canonical_op>] [--limit <n>]
bridge search <query> [--agent <id>] [--op <canonical_op>] [--tool <name>] [--limit <n>]
bridge ui start [--host 127.0.0.1] [--port 0|<port>]
bridge registry list [--installed|--available]
bridge registry validate [--pack <name>|--file <path>]
bridge registry install <pack>
bridge hooks status [--agent <id>]
bridge hooks plan --agent <id>
bridge hooks install --agent <id> --yes
bridge hooks uninstall --agent <id> --yes
bridge memory export [--format markdown|json] [--output <path>]
```

Agent aliases should accept at least:

```text
claude, claude_code, codex, gemini, gemini_cli, opencode, cursor, aider
```

---

## MCP V2 Target

Keep all V1 tools. Add:

```text
bridge_list_agents
bridge_get_timeline
bridge_search_events
bridge_list_registry_packs
bridge_validate_registry_pack
bridge_get_hook_status
bridge_plan_hook_install
bridge_export_project_memory
```

MCP responses stay concise. Raw transcript content is returned only through raw excerpt APIs.

---

## Task 1: Generalize Agent Identity and Adapter Registry

**Files:**
- Modify: `src/types.ts`
- Modify: `src/adapters/types.ts`
- Create: `src/agents/agentRegistry.ts`
- Create: `src/agents/adapterRegistry.ts`
- Modify: `src/service.ts`
- Test: `tests/unit/agentRegistry.test.ts`
- Test: `tests/scenario/cli.test.ts`

- [ ] **Step 1: Write failing tests for V2 agent aliases**

Add tests asserting:

```ts
assert.equal(resolveAgentAlias("gemini").id, "gemini_cli");
assert.equal(resolveAgentAlias("opencode").id, "opencode");
assert.equal(resolveAgentAlias("cursor").id, "cursor");
assert.equal(resolveAgentAlias("aider").id, "aider");
assert.throws(() => resolveAgentAlias("unknown-agent"), /Unknown agent/);
```

Also assert `bridge agents list` includes all built-ins with display names and default session roots.

- [ ] **Step 2: Run focused tests and confirm RED**

```bash
node --test tests/unit/agentRegistry.test.ts tests/scenario/cli.test.ts
```

Expected: fails because `src/agents/agentRegistry.ts` and `bridge agents list` do not exist.

- [ ] **Step 3: Implement minimal registry**

Introduce `AgentId` as a V2 string union:

```ts
export type AgentId = "claude_code" | "codex" | "gemini_cli" | "opencode" | "cursor" | "aider";
```

Create definitions with aliases, display names, and default WSL session roots. Keep `claude`/`codex` aliases stable.

- [ ] **Step 4: Replace fixed service alias helpers**

Route `agentFromAlias`, `cliAgentAlias`, and `displayPrefix` through `agentRegistry.ts`.

- [ ] **Step 5: Run focused tests and full baseline**

```bash
node --test tests/unit/agentRegistry.test.ts tests/scenario/cli.test.ts
node --test tests/**/*.test.ts
```

---

## Task 2: Config V2 Compatibility and Feature Flags

**Files:**
- Modify: `src/config.ts`
- Modify: `src/storage.ts`
- Modify: `src/types.ts`
- Test: `tests/unit/config.test.ts`
- Test: `tests/unit/storage.test.ts`

- [ ] **Step 1: Write failing config tests**

Assert V1 config still loads. Assert default V2 config contains:

```json
{
  "feature_flags": {
    "browser_ui": true,
    "registry_marketplace": true,
    "hook_manager": true,
    "project_memory_export": true,
    "native_stub": false,
    "remote_sync": false,
    "llm_summary": false
  }
}
```

Assert session roots include keys for `gemini_cli`, `opencode`, `cursor`, and `aider`.

- [ ] **Step 2: Run config/storage tests and confirm RED**

```bash
node --test tests/unit/config.test.ts tests/unit/storage.test.ts
```

- [ ] **Step 3: Implement backward-compatible config migration**

Keep `schema_version: "1.0"` for canonical events. Use config `schema_version: "2.0"` only if the loader can also accept V1 files and fill V2 defaults in memory. Do not break existing `.agent-bridge/config.json`.

- [ ] **Step 4: Initialize V2 project-local directories**

Ensure storage creates:

```text
.agent-bridge/exports/
.agent-bridge/ui/
.agent-bridge/registry/packs/
```

- [ ] **Step 5: Run focused and full tests**

```bash
node --test tests/unit/config.test.ts tests/unit/storage.test.ts
node --test tests/**/*.test.ts
```

---

## Task 3: V2 Adapter Fixtures and Parsers

**Files:**
- Create: `src/adapters/geminiCli.ts`
- Create: `src/adapters/opencode.ts`
- Create: `src/adapters/cursor.ts`
- Create: `src/adapters/aider.ts`
- Create: `src/adapters/markdown.ts`
- Modify: `src/adapters/sessionFiles.ts`
- Create: `tests/unit/v2Adapters.test.ts`
- Create: `tests/fixtures/gemini-session.jsonl`
- Create: `tests/fixtures/opencode-session.jsonl`
- Create: `tests/fixtures/cursor-session.jsonl`
- Create: `tests/fixtures/aider-session.md`

- [ ] **Step 1: Write failing adapter tests from local fixtures**

Each adapter must detect a fixture session and parse at least:

```text
session.start
user.message
assistant.message
shell.exec or file.modify when present
context.compact when present
raw_ref with path and line number
```

Unknown records must become narrative `assistant.message` events with raw refs, not disappear.

- [ ] **Step 2: Run adapter tests and confirm RED**

```bash
node --test tests/unit/v2Adapters.test.ts
```

- [ ] **Step 3: Implement conservative parsers**

Use fixture-driven parsing first. Support JSONL and Markdown/log-style records through shared helpers. If a real agent uses SQLite locally, add only the raw provider abstraction in V2 unless a stable local fixture is available.

- [ ] **Step 4: Register V2 adapters**

Add adapters to `adapterRegistry.ts`. `bridge list --agent gemini` and equivalent aliases should work even when no native sessions exist.

- [ ] **Step 5: Run adapter and scenario tests**

```bash
node --test tests/unit/v2Adapters.test.ts tests/scenario/cli.test.ts
```

---

## Task 4: Event Repository, Timeline, and Search

**Files:**
- Create: `src/events/eventRepository.ts`
- Create: `src/events/timeline.ts`
- Create: `src/events/search.ts`
- Modify: `src/service.ts`
- Modify: `src/cli.ts`
- Test: `tests/unit/timeline.test.ts`
- Test: `tests/unit/search.test.ts`
- Test: `tests/scenario/cli.test.ts`

- [ ] **Step 1: Write failing timeline tests**

Assert timeline can filter by agent, session, canonical op, and limit. Assert compact boundaries are shown as boundaries, not ordinary assistant text.

- [ ] **Step 2: Write failing search tests**

Assert search returns bounded snippets, raw refs, canonical op, source agent, session id, and match score/order. Test filters:

```text
--agent
--op
--tool
--limit
```

- [ ] **Step 3: Run tests and confirm RED**

```bash
node --test tests/unit/timeline.test.ts tests/unit/search.test.ts
```

- [ ] **Step 4: Implement repository and pure query functions**

Keep event loading separate from formatting. Repository takes `BridgeServiceContext`, adapter registry, and project identity.

- [ ] **Step 5: Add CLI commands**

Implement:

```bash
bridge timeline --limit 20
bridge search "pytest" --agent claude --limit 10
```

Output must be concise and include raw refs.

- [ ] **Step 6: Run focused and full tests**

```bash
node --test tests/unit/timeline.test.ts tests/unit/search.test.ts tests/scenario/cli.test.ts
node --test tests/**/*.test.ts
```

---

## Task 5: Renderer Registry and Multi-Target Packets

**Files:**
- Create: `src/renderers/rendererRegistry.ts`
- Create: `src/renderers/markdownRenderer.ts`
- Modify: `src/packet.ts`
- Modify: `src/service.ts`
- Test: `tests/unit/packet.test.ts`
- Test: `tests/unit/renderers.test.ts`

- [ ] **Step 1: Write failing renderer tests**

Assert target prompts differ for:

```text
codex
claude_code
gemini_cli
opencode
cursor
aider
markdown
```

Assert unmapped target renderers fall back to Markdown narrative, not a crash.

- [ ] **Step 2: Run renderer tests and confirm RED**

```bash
node --test tests/unit/renderers.test.ts tests/unit/packet.test.ts
```

- [ ] **Step 3: Extract prompt generation**

Move target-specific continuation text out of `packet.ts` into renderer registry functions.

- [ ] **Step 4: Add V2 target guidance**

Gemini/opencode/Cursor/Aider renderers should emphasize semantic replay, raw evidence, file diffs, and command verification without claiming native resume equivalence.

- [ ] **Step 5: Run packet tests and full tests**

```bash
node --test tests/unit/renderers.test.ts tests/unit/packet.test.ts
node --test tests/**/*.test.ts
```

---

## Task 6: Registry Marketplace

**Files:**
- Create: `src/registry/marketplace.ts`
- Modify: `src/registry.ts`
- Modify: `src/storage.ts`
- Modify: `src/cli.ts`
- Test: `tests/unit/registryMarketplace.test.ts`
- Test: `tests/scenario/cli.test.ts`

- [ ] **Step 1: Write failing marketplace tests**

Assert built-in packs exist:

```text
core-v1
v2-gemini
v2-opencode
v2-cursor
v2-aider
```

Assert validation rejects missing `source_agent`, unknown `canonical_op`, invalid replayability, and duplicate mappings.

- [ ] **Step 2: Run tests and confirm RED**

```bash
node --test tests/unit/registryMarketplace.test.ts
```

- [ ] **Step 3: Implement local pack model**

No network marketplace in V2. Built-in packs live in code or package fixtures; installed packs copy to `.agent-bridge/registry/packs/<pack>.json`.

- [ ] **Step 4: Add CLI commands**

Implement:

```bash
bridge registry list --available
bridge registry validate --pack v2-gemini
bridge registry install v2-gemini
```

- [ ] **Step 5: Run focused and full tests**

```bash
node --test tests/unit/registryMarketplace.test.ts tests/unit/registry.test.ts tests/scenario/cli.test.ts
node --test tests/**/*.test.ts
```

---

## Task 7: Hook Manager

**Files:**
- Create: `src/hooks/manager.ts`
- Modify: `src/hooks.ts`
- Modify: `src/cli.ts`
- Modify: `src/mcp.ts`
- Test: `tests/unit/hookManager.test.ts`
- Test: `tests/scenario/cli.test.ts`

- [ ] **Step 1: Write failing hook status and plan tests**

Assert:

```text
bridge hooks status
bridge hooks status --agent claude
bridge hooks plan --agent codex
```

do not mutate native stores and return planned files/actions plus current coverage.

- [ ] **Step 2: Write guarded install tests**

Assert install/uninstall without `--yes` fails with an explicit confirmation error. Assert tests use temp directories only.

- [ ] **Step 3: Run tests and confirm RED**

```bash
node --test tests/unit/hookManager.test.ts tests/scenario/cli.test.ts
```

- [ ] **Step 4: Implement status/dry-run first**

Support status and plan for all agents. Installers may initially report `unsupported` for agents without known hook APIs.

- [ ] **Step 5: Implement explicit install/uninstall where safe**

Only write under project-local `.agent-bridge/hooks/` unless an adapter has a clearly defined native hook target and the command includes `--yes`.

- [ ] **Step 6: Run tests**

```bash
node --test tests/unit/hookManager.test.ts tests/scenario/cli.test.ts
```

---

## Task 8: Project Memory Export

**Files:**
- Create: `src/export/projectMemory.ts`
- Modify: `src/cli.ts`
- Modify: `src/mcp.ts`
- Test: `tests/unit/projectMemory.test.ts`
- Test: `tests/scenario/cli.test.ts`
- Test: `tests/scenario/mcp.test.ts`

- [ ] **Step 1: Write failing export tests**

Assert Markdown and JSON exports include:

```text
project identity
session list
timeline summary
files touched
commands/test commands
unresolved tasks
compact/loss boundaries
ledger latest events
raw refs, not full transcripts
```

- [ ] **Step 2: Run tests and confirm RED**

```bash
node --test tests/unit/projectMemory.test.ts
```

- [ ] **Step 3: Implement export service**

Default output paths:

```text
.agent-bridge/exports/project-memory.md
.agent-bridge/exports/project-memory.json
```

- [ ] **Step 4: Add CLI and MCP**

Implement:

```bash
bridge memory export --format markdown
bridge memory export --format json
bridge_export_project_memory
```

- [ ] **Step 5: Run focused and full tests**

```bash
node --test tests/unit/projectMemory.test.ts tests/scenario/cli.test.ts tests/scenario/mcp.test.ts
node --test tests/**/*.test.ts
```

---

## Task 9: Local Browser UI

**Files:**
- Create: `src/ui/server.ts`
- Create: `src/ui/assets/index.html`
- Create: `src/ui/assets/app.js`
- Create: `src/ui/assets/styles.css`
- Modify: `src/cli.ts`
- Test: `tests/unit/uiServer.test.ts`
- Test: `tests/scenario/cli.test.ts`

- [ ] **Step 1: Write failing UI server tests**

Assert `createUiServer()` serves:

```text
GET /
GET /api/agents
GET /api/sessions
GET /api/timeline
GET /api/search?q=...
GET /api/sync/status
GET /api/registry/packs
```

No browser automation is required for the first backend tests.

- [ ] **Step 2: Run UI tests and confirm RED**

```bash
node --test tests/unit/uiServer.test.ts
```

- [ ] **Step 3: Implement native Node HTTP server**

Avoid new dependencies. Use small static assets. The first screen should be the actual workbench, not a marketing landing page.

- [ ] **Step 4: Add CLI command**

Implement:

```bash
bridge ui start --host 127.0.0.1 --port 0
```

The command prints the chosen URL. Tests should start and stop the server programmatically.

- [ ] **Step 5: Run focused and full tests**

```bash
node --test tests/unit/uiServer.test.ts tests/scenario/cli.test.ts
node --test tests/**/*.test.ts
```

Manual browser verification can happen only after backend tests pass.

---

## Task 10: MCP V2 Tools

**Files:**
- Modify: `src/mcp.ts`
- Modify: `src/mcpServer.ts`
- Test: `tests/scenario/mcp.test.ts`
- Test: `tests/scenario/mcpServer.test.ts`

- [ ] **Step 1: Write failing MCP facade tests**

Assert tools:

```text
bridge_list_agents
bridge_get_timeline
bridge_search_events
bridge_list_registry_packs
bridge_validate_registry_pack
bridge_get_hook_status
bridge_plan_hook_install
bridge_export_project_memory
```

return concise JSON with raw refs rather than full transcript text.

- [ ] **Step 2: Write failing JSON-RPC tool definition tests**

Assert `tools/list` exposes V2 tools with input schemas.

- [ ] **Step 3: Run MCP tests and confirm RED**

```bash
node --test tests/scenario/mcp.test.ts tests/scenario/mcpServer.test.ts
```

- [ ] **Step 4: Implement MCP functions and routing**

Reuse service functions from CLI; do not duplicate query or export logic.

- [ ] **Step 5: Run MCP and full tests**

```bash
node --test tests/scenario/mcp.test.ts tests/scenario/mcpServer.test.ts
node --test tests/**/*.test.ts
```

---

## Task 11: README and V2 Acceptance Audit

**Files:**
- Modify: `README.md`
- Test: all tests

- [ ] **Step 1: Update docs**

Document:

```text
WSL-only environment rule
V2 commands
new adapters
timeline/search
browser UI
registry marketplace
hook manager guardrails
project memory export
MCP V2 tools
```

- [ ] **Step 2: Run typecheck**

```bash
node node_modules/typescript/bin/tsc --noEmit
```

- [ ] **Step 3: Run full test suite**

```bash
node --test tests/**/*.test.ts
```

- [ ] **Step 4: Run representative CLI checks**

```bash
node src/cli.ts agents list
node src/cli.ts timeline --limit 5
node src/cli.ts search test --limit 5
node src/cli.ts registry list --available
node src/cli.ts hooks status
node src/cli.ts memory export --format markdown
node src/cli.ts doctor
```

- [ ] **Step 5: Confirm no native history mutation**

Search source for writes outside `.agent-bridge/` and verify native store writes are guarded behind explicit hook/native-stub commands.

```bash
grep -R -n -E 'writeFile|appendFile|mkdir|rm|rename|copyFile' src
```

Expected: writes are project-local by default; native stores require explicit guarded commands.

---

## Acceptance Criteria

V2 is complete only when all of the following are true:

- `bridge agents list` shows Claude Code, Codex, Gemini CLI, opencode, Cursor, and Aider.
- `bridge list --agent <agent>` works for all V2 agents and gracefully reports no sessions when none exist.
- New adapters parse fixtures into normalized events with raw refs and preserve unknown records.
- `bridge handoff` can target every V2 agent and produces target-specific guidance without full raw transcript injection.
- `bridge timeline` and `bridge search` return bounded, raw-ref-linked event views.
- `bridge registry list/validate/install` works for local built-in packs.
- `bridge hooks status` and `bridge hooks plan` are non-mutating; install/uninstall require explicit confirmation.
- `bridge memory export` creates Markdown and JSON project memory files under `.agent-bridge/exports/`.
- `bridge ui start` serves a local workbench backed by the same services as CLI/MCP.
- V2 MCP tools are exposed and tested through the JSON-RPC stdio server.
- Typecheck passes.
- Full test suite passes.
- Representative CLI checks pass in WSL `codingagent`.
- No command writes to native agent history by default.

## Non-Goals For V2

- No remote encrypted sync.
- No team ledger or policy engine.
- No registry marketplace network downloads.
- No claim of native cross-agent resume equivalence.
- No dependency on Windows environment.
- No frontend framework or bundled build chain unless separately approved.

