# Agent Context Bridge V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local-first Linux/WSL bridge that parses Claude Code and Codex sessions into canonical events, maps capabilities, renders target handoff packets, exposes raw evidence, and maintains an append-only relay ledger.

**Architecture:** The core is adapter-driven: session detectors and parsers produce `NormalizedEvent[]`, registry data maps tool semantics, renderers generate target-specific packets, and CLI/MCP entry points call the same services. Storage is project-local under `.agent-bridge/`; native session mutation stays disabled unless explicitly enabled later.

**Tech Stack:** TypeScript ESM on Node.js, Node test runner for local verification, package metadata prepared for `tsx`, `vitest`, and `zod` when dependencies are installed.

---

### Task 1: Core Types, Config, Registry, Identity

**Files:**
- Create: `src/types.ts`
- Create: `src/config.ts`
- Create: `src/projectIdentity.ts`
- Create: `src/registry.ts`
- Test: `tests/unit/config.test.ts`
- Test: `tests/unit/projectIdentity.test.ts`
- Test: `tests/unit/registry.test.ts`

- [x] Write failing tests for Linux/WSL defaults, POSIX path normalization, git root/remote identity, default mappings, and unknown mapping reports.
- [x] Run tests and confirm they fail due missing modules.
- [x] Implement the minimal modules.
- [x] Rerun tests and confirm they pass.

### Task 2: Adapter ABI, Session Detection, Parsers

**Files:**
- Create: `src/adapters/types.ts`
- Create: `src/adapters/claudeCode.ts`
- Create: `src/adapters/codex.ts`
- Create: `src/parsers/jsonl.ts`
- Test: `tests/unit/adapters.test.ts`
- Test fixtures: `tests/fixtures/claude-session.jsonl`, `tests/fixtures/codex-session.jsonl`

- [x] Write failing parser tests for user/assistant messages, shell/tool calls, file reads/search/modifies, plans, MCP calls, compact events, and raw line refs.
- [x] Implement robust JSONL parsing that preserves unknown events as narrative evidence.
- [x] Implement detectors that scan configured session roots and return `DetectedSession` with confidence and project match.
- [x] Rerun parser/detector tests.

### Task 3: Packet Rendering and Raw Evidence

**Files:**
- Create: `src/packet.ts`
- Create: `src/raw.ts`
- Test: `tests/unit/packet.test.ts`
- Test: `tests/unit/raw.test.ts`

- [x] Write failing tests for Claude-to-Codex and Codex-to-Claude packet differences, mapping summaries, touched files, commands/tests, unresolved tasks, loss reports, confidence, raw refs, and bounded raw excerpts.
- [x] Implement renderers and raw excerpt APIs.
- [x] Rerun packet/raw tests.

### Task 4: Ledger, Sync Status, Hooks Fallback

**Files:**
- Create: `src/ledger.ts`
- Create: `src/sync.ts`
- Test: `tests/unit/ledger.test.ts`
- Test: `tests/unit/sync.test.ts`

- [x] Write failing tests for append-only JSONL writes, phase owner changes, status summaries, overlapping file conflict detection, and polling fallback for `/mnt/c` projects.
- [x] Implement ledger and sync services.
- [x] Rerun ledger/sync tests.

### Task 5: CLI and MCP Facade

**Files:**
- Create: `src/cli.ts`
- Create: `src/mcp.ts`
- Test: `tests/scenario/cli.test.ts`
- Test: `tests/scenario/mcp.test.ts`

- [x] Write failing scenario tests for `detect`, `list`, `open`, `handoff`, `raw`, `sync status`, and `phase set`.
- [x] Implement CLI argument handling with concise Markdown/text output.
- [x] Implement MCP tool functions backed by the same core services, plus a newline-delimited JSON-RPC stdio MCP entrypoint.
- [x] Rerun scenario tests.

### Task 6: Acceptance Audit

**Files:**
- Modify only files needed by failing tests.

- [x] Run the full test suite.
- [x] Run representative CLI commands in the actual workspace.
- [x] Confirm no code writes to Claude/Codex native history unless native stub mode is enabled.
- [x] Confirm `.agent-bridge/` storage files are project-local.
