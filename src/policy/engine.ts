import type { AgentId, BridgePolicy, PolicyAction } from "../types.ts";

export interface PolicyCheck {
  action: PolicyAction;
  agent: AgentId;
  rawChars?: number;
}

export interface PolicyDecision {
  allowed: boolean;
  reason: string;
}

export function defaultPolicy(): BridgePolicy {
  return {
    schema_version: "1.0",
    remote_sync: {
      enabled: false,
      allowed_agents: [],
    },
    native_mutation: {
      enabled: false,
      allowed_agents: [],
    },
    raw_access: {
      allow_full_raw: false,
      max_chars: 20_000,
    },
    collaboration: {
      allowed_agents: ["claude_code", "codex", "gemini_cli", "opencode", "cursor", "aider"],
      require_owner_for_turns: true,
    },
  };
}

export function mergePolicy(base: BridgePolicy, overrides: PartialDeep<BridgePolicy>): BridgePolicy {
  return {
    ...base,
    ...overrides,
    remote_sync: {
      ...base.remote_sync,
      ...(overrides.remote_sync ?? {}),
    },
    native_mutation: {
      ...base.native_mutation,
      ...(overrides.native_mutation ?? {}),
    },
    raw_access: {
      ...base.raw_access,
      ...(overrides.raw_access ?? {}),
    },
    collaboration: {
      ...base.collaboration,
      ...(overrides.collaboration ?? {}),
    },
  };
}

export function evaluatePolicy(policy: BridgePolicy, check: PolicyCheck): PolicyDecision {
  if (check.action === "remote.push" || check.action === "remote.pull") {
    if (!policy.remote_sync.enabled) {
      return deny(`${check.action} denied: remote sync is disabled by policy.`);
    }
    return agentAllowed(policy.remote_sync.allowed_agents, check.agent, `${check.action} allowed by policy.`);
  }

  if (check.action === "native.write") {
    if (!policy.native_mutation.enabled) {
      return deny("native.write denied: native mutation is disabled by policy.");
    }
    return agentAllowed(policy.native_mutation.allowed_agents, check.agent, "native.write allowed by policy.");
  }

  if (check.action === "raw.full") {
    return policy.raw_access.allow_full_raw ? allow("raw.full allowed by policy.") : deny("raw.full denied: full raw transcript access is disabled by policy.");
  }

  if (check.action === "raw.excerpt") {
    const rawChars = check.rawChars ?? 0;
    return rawChars <= policy.raw_access.max_chars
      ? allow("raw.excerpt allowed by policy.")
      : deny(`raw.excerpt denied: requested ${rawChars} chars exceeds policy max ${policy.raw_access.max_chars}.`);
  }

  if (check.action === "collab.turn") {
    return agentAllowed(policy.collaboration.allowed_agents, check.agent, "collab.turn allowed by policy.");
  }

  return deny(`Unknown policy action: ${check.action}`);
}

function agentAllowed(allowedAgents: AgentId[], agent: AgentId, success: string): PolicyDecision {
  return allowedAgents.includes(agent) ? allow(success) : deny(`${agent} is not allowed by policy.`);
}

function allow(reason: string): PolicyDecision {
  return { allowed: true, reason };
}

function deny(reason: string): PolicyDecision {
  return { allowed: false, reason };
}

type PartialDeep<T> = {
  [K in keyof T]?: T[K] extends Array<infer U> ? U[] : T[K] extends object ? PartialDeep<T[K]> : T[K];
};
