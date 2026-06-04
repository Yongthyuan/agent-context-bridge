# CC Switch Compatibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a low-coupling CC Switch compatibility layer that lets CC Switch consume Agent Context Bridge as a local context handoff MCP integration.

**Architecture:** Add a focused `src/integrations/ccSwitch.ts` module that maps existing bridge sessions into CC Switch-facing metadata and manifest structures. Wire it into the existing CLI and MCP facade without changing packet rendering or adapter internals.

**Tech Stack:** TypeScript ESM, Node built-in test runner, existing bridge service/adapters/MCP server.

---

### Task 1: Add Compatibility Module

**Files:**
- Create: `src/integrations/ccSwitch.ts`
- Test: `tests/unit/ccSwitch.test.ts`

- [x] **Step 1: Write the failing test**

```ts
import {
  buildCcSwitchManifest,
  createCcSwitchSessionIndex,
} from "../../src/integrations/ccSwitch.ts";
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test tests/unit/ccSwitch.test.ts`

Expected: FAIL with `Cannot find module ... src/integrations/ccSwitch.ts`.

- [x] **Step 3: Implement the module**

Create manifest, session index, provider ID mapping, resume command mapping, and handoff result helpers.

- [x] **Step 4: Run test to verify it passes**

Run: `node --test tests/unit/ccSwitch.test.ts`

Expected: PASS.

### Task 2: Wire CLI

**Files:**
- Modify: `src/cli.ts`
- Test: `tests/scenario/cli.test.ts`

- [x] **Step 1: Add CLI tests**

Add tests for `bridge cc-switch manifest` and `bridge cc-switch sessions --target codex`.

- [x] **Step 2: Verify red**

Run the CLI scenario test and confirm the new command is unknown.

- [x] **Step 3: Implement commands**

Add `cc-switch manifest`, `cc-switch sessions`, and `cc-switch handoff` branches using the new integration module.

- [x] **Step 4: Verify green**

Run the CLI scenario test.

### Task 3: Wire MCP

**Files:**
- Modify: `src/mcp.ts`
- Modify: `src/mcpServer.ts`
- Test: `tests/scenario/mcpServer.test.ts`

- [x] **Step 1: Add MCP tests**

Assert tool list includes `bridge_cc_switch_manifest`, `bridge_cc_switch_sessions`, and `bridge_cc_switch_handoff`; call `bridge_cc_switch_sessions`.

- [x] **Step 2: Verify red**

Run the MCP scenario test and confirm the new tools are missing.

- [x] **Step 3: Implement MCP facade and tool definitions**

Add handlers and schemas that call the compatibility module.

- [x] **Step 4: Verify green**

Run the MCP scenario test.

### Task 4: Final Verification

**Files:**
- All changed source and test files.

- [x] **Step 1: Run focused tests**

Run:

```bash
node --test tests/unit/ccSwitch.test.ts
node --test tests/scenario/cli.test.ts
node --test tests/scenario/mcpServer.test.ts
```

- [x] **Step 2: Run typecheck**

Run:

```bash
node node_modules/typescript/bin/tsc --noEmit
```
