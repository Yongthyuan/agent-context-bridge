import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultPolicy, evaluatePolicy, mergePolicy } from "../../src/policy/engine.ts";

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
  assert.match(decision.reason, /allowed/i);
});

test("policy bounds raw transcript exposure by configured max chars", () => {
  const policy = mergePolicy(defaultPolicy(), {
    raw_access: { allow_full_raw: false, max_chars: 512 },
  });

  assert.equal(evaluatePolicy(policy, { action: "raw.full", agent: "claude_code" }).allowed, false);
  assert.equal(evaluatePolicy(policy, { action: "raw.excerpt", agent: "claude_code", rawChars: 600 }).allowed, false);
  assert.equal(evaluatePolicy(policy, { action: "raw.excerpt", agent: "claude_code", rawChars: 256 }).allowed, true);
});
