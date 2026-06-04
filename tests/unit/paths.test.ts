import assert from "node:assert/strict";
import { test } from "node:test";

import { toInternalPosixPath } from "../../src/paths.ts";

test("converts WSL UNC paths to Linux internal POSIX paths", () => {
  assert.equal(
    toInternalPosixPath("\\\\wsl.localhost\\Ubuntu\\home\\user\\projects\\agent-context-bridge"),
    "/home/user/projects/agent-context-bridge",
  );
  assert.equal(
    toInternalPosixPath("//wsl$/Ubuntu/workspace/agent-context-bridge"),
    "/workspace/agent-context-bridge",
  );
});

test("preserves ordinary POSIX and non-WSL paths with forward slashes", () => {
  assert.equal(toInternalPosixPath("/workspace/agent-context-bridge"), "/workspace/agent-context-bridge");
  assert.equal(toInternalPosixPath("C:\\Users\\dev\\project"), "C:/Users/dev/project");
});
