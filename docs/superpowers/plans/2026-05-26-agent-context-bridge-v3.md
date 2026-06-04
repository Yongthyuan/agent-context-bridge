# Agent Context Bridge V3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the local-first bridge from a V2 multi-agent workbench into a V3 compatibility protocol with version negotiation, local policy enforcement, encrypted sync bundles, team audit ledger, and multi-agent collaboration sessions.

**Architecture:** V3 layers new protocol, policy, remote, team, and collaboration services on top of the existing normalized-event, registry, CLI, MCP, and UI services. All V3 features remain project-local by default, remote sync is explicit and encrypted, and no native agent session store is mutated unless a guarded experimental flag is enabled.

**Tech Stack:** TypeScript ESM, Node.js built-in `crypto`/`fs`/`http`, Node test runner, existing project-local dependencies only. Verification must run in WSL through `/home/user/anaconda3/bin/conda run -n codingagent`.

---

## Scope

V3 implements:

- Agent Context Compatibility Protocol descriptor for bridge, agents, canonical event schema, registry, packets, ledger, policy, remote sync, and collaboration.
- Registry version negotiation for agent pairs and installed/built-in packs.
- Policy engine with default-deny controls for remote sync, native mutation, raw exposure, and agent participation.
- Hash-chained team ledger with audit and tamper detection.
- Encrypted remote sync bundles using a user-provided key from an environment variable and a local directory backend.
- Multi-agent collaboration session state with participants, mode, owner, phase, turns, and conflict warnings.
- CLI, MCP, and UI endpoints backed by the same services.
- README documentation and WSL-only verification.

V3 does not implement:

- Hosted remote service, network transport, user accounts, or team server.
- Lossless native cross-agent resume.
- Direct mutation of Claude/Codex/Gemini/opencode/Cursor/Aider native histories by default.
- New npm packages or Windows environment setup.

## Files

- Create: `src/protocol/schema.ts`
- Create: `src/protocol/negotiation.ts`
- Create: `src/policy/engine.ts`
- Create: `src/team/ledger.ts`
- Create: `src/remote/encryption.ts`
- Create: `src/remote/sync.ts`
- Create: `src/collab/session.ts`
- Modify: `src/types.ts`
- Modify: `src/config.ts`
- Modify: `src/storage.ts`
- Modify: `src/registry.ts`
- Modify: `src/registry/marketplace.ts`
- Modify: `src/sync.ts`
- Modify: `src/cli.ts`
- Modify: `src/mcp.ts`
- Modify: `src/mcpServer.ts`
- Modify: `src/ui/server.ts`
- Modify: `src/ui/assets/app.js`
- Modify: `src/ui/assets/index.html`
- Modify: `src/ui/assets/styles.css`
- Modify: `README.md`
- Test: `tests/unit/protocol.test.ts`
- Test: `tests/unit/policy.test.ts`
- Test: `tests/unit/teamLedger.test.ts`
- Test: `tests/unit/remoteSync.test.ts`
- Test: `tests/unit/collab.test.ts`
- Test: existing CLI/MCP/UI scenario tests

## Task 1: Protocol Descriptor and Negotiation

- [ ] **Step 1: Write failing tests**

Create `tests/unit/protocol.test.ts` covering:

```ts
test("protocol descriptor exposes V3 compatibility surfaces", () => {
  const descriptor = buildProtocolDescriptor();
  assert.equal(descriptor.protocol_version, "3.0");
  assert.equal(descriptor.bridge.schema_version, "3.0");
  assert.ok(descriptor.capabilities.includes("registry.version_negotiation"));
  assert.ok(descriptor.capabilities.includes("remote.encrypted_bundle"));
  assert.ok(descriptor.agents.some((agent) => agent.id === "codex"));
});

test("agent negotiation reports shared canonical operations and registry gaps", () => {
  const report = negotiateAgents({
    sourceAgent: "codex",
    targetAgent: "claude_code",
    registry: createDefaultRegistry(),
  });
  assert.equal(report.protocol_version, "3.0");
  assert.equal(report.source_agent, "codex");
  assert.equal(report.target_agent, "claude_code");
  assert.ok(report.shared_canonical_ops.includes("shell.exec"));
  assert.ok(report.registry_mappings.some((mapping) => mapping.source_tool === "exec_command"));
});
```

- [ ] **Step 2: Run RED**

```bash
node --test tests/unit/protocol.test.ts
```

Expected: fails because `src/protocol/*` does not exist.

- [ ] **Step 3: Implement protocol modules**

Add protocol descriptor types and pure negotiation functions. Negotiation must not read or write files.

- [ ] **Step 4: Run GREEN**

```bash
node --test tests/unit/protocol.test.ts
```

Expected: pass.

## Task 2: Registry V3 Version Negotiation

- [ ] **Step 1: Write failing tests**

Extend `tests/unit/registryMarketplace.test.ts` and `tests/unit/registry.test.ts` to cover:

```ts
test("V3 registry packs declare compatibility and negotiate agent pairs", () => {
  const pack = registryPackById("v3-protocol");
  const validation = validateRegistryPack(pack);
  assert.equal(validation.valid, true);
  assert.equal(pack.registry_version, "3.0");
  assert.ok(pack.compatible_protocols.includes("3.0"));
});
```

- [ ] **Step 2: Run RED**

```bash
node --test tests/unit/registry.test.ts tests/unit/registryMarketplace.test.ts
```

Expected: fails because V3 pack fields and negotiation are missing.

- [ ] **Step 3: Implement pack metadata compatibility**

Update registry pack validation to accept V1-compatible packs and V3 metadata. Add built-in `v3-protocol`.

- [ ] **Step 4: Run GREEN**

```bash
node --test tests/unit/registry.test.ts tests/unit/registryMarketplace.test.ts
```

Expected: pass.

## Task 3: Policy Engine

- [ ] **Step 1: Write failing tests**

Create `tests/unit/policy.test.ts` covering default-deny and explicit allow:

```ts
test("default policy denies remote push and native mutation", () => {
  const policy = defaultPolicy();
  assert.equal(evaluatePolicy(policy, { action: "remote.push", agent: "codex" }).allowed, false);
  assert.equal(evaluatePolicy(policy, { action: "native.write", agent: "codex" }).allowed, false);
});

test("policy allows explicitly enabled remote push for allowed agents", () => {
  const policy = mergePolicy(defaultPolicy(), {
    remote_sync: { enabled: true, allowed_agents: ["codex"] },
  });
  const decision = evaluatePolicy(policy, { action: "remote.push", agent: "codex" });
  assert.equal(decision.allowed, true);
});
```

- [ ] **Step 2: Run RED**

```bash
node --test tests/unit/policy.test.ts
```

Expected: fails because policy module does not exist.

- [ ] **Step 3: Implement policy module and config defaults**

Add V3 policy defaults to config and a pure evaluator. Loader must accept existing V1/V2 config and fill policy defaults.

- [ ] **Step 4: Run GREEN**

```bash
node --test tests/unit/policy.test.ts tests/unit/config.test.ts
```

Expected: pass.

## Task 4: Team Ledger

- [ ] **Step 1: Write failing tests**

Create `tests/unit/teamLedger.test.ts` covering append-only hash chain and audit failure on tamper.

- [ ] **Step 2: Run RED**

```bash
node --test tests/unit/teamLedger.test.ts
```

Expected: fails because team ledger module does not exist.

- [ ] **Step 3: Implement team ledger**

Write `.agent-bridge/team-ledger.jsonl` entries with `entry_hash` and `previous_hash`. Audit must return `valid: false` with the first bad line when a chain mismatch is detected.

- [ ] **Step 4: Run GREEN**

```bash
node --test tests/unit/teamLedger.test.ts
```

Expected: pass.

## Task 5: Encrypted Remote Sync Bundles

- [ ] **Step 1: Write failing tests**

Create `tests/unit/remoteSync.test.ts` covering:

- default policy denies push;
- push with allowed policy and key env writes one encrypted JSON bundle;
- encrypted bundle does not contain plain text summary;
- pull with correct key restores decrypted payload;
- pull with wrong key fails.

- [ ] **Step 2: Run RED**

```bash
node --test tests/unit/remoteSync.test.ts
```

Expected: fails because remote sync module does not exist.

- [ ] **Step 3: Implement encryption and local directory backend**

Use Node `crypto` AES-256-GCM with a SHA-256-derived key from the env value. Write only under explicit `--to` or `--from` directories and require policy allow plus `--yes` at CLI level.

- [ ] **Step 4: Run GREEN**

```bash
node --test tests/unit/remoteSync.test.ts
```

Expected: pass.

## Task 6: Collaboration Sessions

- [ ] **Step 1: Write failing tests**

Create `tests/unit/collab.test.ts` covering start/status/turn and non-owner warning.

- [ ] **Step 2: Run RED**

```bash
node --test tests/unit/collab.test.ts
```

Expected: fails because collab module does not exist.

- [ ] **Step 3: Implement collab session state**

Store `.agent-bridge/collab/session.json`. State includes participants, mode, owner, phase, turns, warnings, and updated timestamp.

- [ ] **Step 4: Run GREEN**

```bash
node --test tests/unit/collab.test.ts
```

Expected: pass.

## Task 7: CLI, MCP, UI Integration

- [ ] **Step 1: Write failing scenario tests**

Extend CLI/MCP/UI tests for:

```bash
bridge protocol inspect
bridge protocol negotiate --from codex --to claude
bridge registry negotiate --from codex --to claude
bridge policy show
bridge policy check remote.push --agent codex
bridge team append --actor yyq --agent codex --summary "Implemented V3"
bridge team audit
bridge remote status
bridge collab start --agents codex,claude --mode single_driver
bridge collab status
bridge collab turn --owner claude --phase review
```

MCP tools:

```text
bridge_get_protocol_descriptor
bridge_negotiate_protocol
bridge_check_policy
bridge_get_team_audit
bridge_get_remote_status
bridge_get_collab_status
```

- [ ] **Step 2: Run RED**

```bash
node --test tests/scenario/cli.test.ts tests/scenario/mcp.test.ts tests/scenario/mcpServer.test.ts tests/unit/uiServer.test.ts
```

Expected: fails because entrypoints are missing.

- [ ] **Step 3: Implement entrypoints**

Wire V3 services into CLI, MCP facade, JSON-RPC tool definitions, and UI JSON endpoints.

- [ ] **Step 4: Run GREEN**

```bash
node --test tests/scenario/cli.test.ts tests/scenario/mcp.test.ts tests/scenario/mcpServer.test.ts tests/unit/uiServer.test.ts
```

Expected: pass.

## Task 8: Documentation and Acceptance Audit

- [ ] **Step 1: Update README**

Document V3 features, commands, MCP tools, storage files, security defaults, and WSL `codingagent` verification commands.

- [ ] **Step 2: Run full verification**

```bash
npm test
npm run typecheck
```

Expected: both pass.

- [ ] **Step 3: Run representative V3 CLI checks**

```bash
node src/cli.ts protocol inspect
node src/cli.ts protocol negotiate --from codex --to claude
node src/cli.ts registry negotiate --from codex --to claude
node src/cli.ts policy show
node src/cli.ts policy check remote.push --agent codex
node src/cli.ts team audit
node src/cli.ts remote status
node src/cli.ts collab status
node src/cli.ts doctor
```

- [ ] **Step 4: Confirm write boundaries**

Run source write audit:

```bash
grep -R -n -E 'writeFile|appendFile|mkdir|rm|rename|copyFile' src
```

Expected: default writes stay under `.agent-bridge`; remote writes require explicit directory/key/`--yes`; native writes remain disabled by default.

## Acceptance Criteria

- `bridge protocol inspect` reports protocol version `3.0` and all V3 capability names.
- `bridge protocol negotiate --from codex --to claude` reports shared canonical ops, registry mappings, gaps, and confidence.
- `bridge registry negotiate --from codex --to claude` reports V3 registry metadata and compatibility.
- `bridge policy check remote.push --agent codex` denies by default with a specific reason.
- Policy can explicitly allow remote push without enabling native writes.
- `bridge team append` writes hash-chained `.agent-bridge/team-ledger.jsonl` entries.
- `bridge team audit` validates the chain and detects tampering.
- `bridge remote push/pull` use encrypted local directory bundles and require explicit allow, key env, and `--yes`.
- Encrypted bundles do not contain plain text summaries or raw transcript evidence.
- `bridge collab start/status/turn` manages a multi-agent collaboration session and marks non-owner warnings.
- V3 MCP tools are listed and callable through JSON-RPC.
- UI exposes V3 protocol, policy, team, remote, and collab JSON endpoints.
- Typecheck passes.
- Full tests pass.
- Representative V3 CLI checks pass in WSL `codingagent`.
- No default command writes native agent history.
