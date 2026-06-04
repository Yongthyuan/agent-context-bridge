# Repository Guidelines

## Project Structure & Module Organization

This is a TypeScript ESM project for a local-first agent context bridge. Source code lives in `src/`, organized by responsibility:

- `src/adapters/`, `src/agents/`, and `src/renderers/` handle agent integrations and output formats.
- `src/protocol/`, `src/policy/`, `src/registry/`, `src/team/`, `src/remote/`, and `src/collab/` contain V3 coordination features.
- `src/ui/assets/` contains the small browser UI.
- `tests/unit/` contains focused module tests, `tests/scenario/` contains CLI/MCP scenarios, and `tests/fixtures/` stores sample agent transcripts.
- `.agent-bridge/` is project-local runtime state and should not be committed.

## Build, Test, and Development Commands

Requires Node.js `>=24`. In this WSL workspace, prefer the local conda environment:

```bash
node --test tests/**/*.test.ts
node node_modules/typescript/bin/tsc --noEmit
```

Common npm scripts:

- `npm test`: run all Node test files.
- `npm run test:unit`: run `tests/unit/*.test.ts`.
- `npm run test:scenario`: run scenario tests.
- `npm run typecheck`: run TypeScript without emitting files.
- `npm run dev -- <command>`: run the CLI through `tsx`, for example `npm run dev -- agents list`.
- `npm run mcp:dev`: run the MCP server through `tsx`.

## Coding Style & Naming Conventions

Use strict TypeScript with ESM imports and explicit `.ts` extensions for local modules. Follow the existing style: two-space indentation, double quotes, named exports, `camelCase` functions/variables, `PascalCase` types, and descriptive file names such as `eventRepository.ts` or `remoteSync.test.ts`. Keep modules small and responsibility-focused; prefer existing service helpers over duplicating CLI logic.

## Testing Guidelines

Tests use Node's built-in `node:test` plus `node:assert/strict`. Name tests `*.test.ts` and place them under `tests/unit/` or `tests/scenario/`. Add fixture updates under `tests/fixtures/` only when parser behavior requires it. For changes touching CLI, MCP, protocol, policy, sync, or storage behavior, run both the relevant targeted test and `npm run typecheck`.

## Commit & Pull Request Guidelines

Use concise, imperative commit subjects, for example `Fix policy check for remote sync`. Keep commits scoped to one behavior change. Pull requests should include a short purpose statement, changed commands or APIs, verification output, and any compatibility or security implications. Link related issues when available and include screenshots only for `src/ui/assets/` changes.

## Security & Configuration Tips

The bridge is local-first and default-deny. Do not commit `.agent-bridge/`, raw transcripts, remote sync bundles, keys, logs, or generated exports. Remote sync and native write paths require explicit policy checks and user intent; preserve those guardrails when modifying code.
