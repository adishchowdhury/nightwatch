/** Test data only. Nothing here is evidence of a real run. */
import type { ReadinessInput } from "../../src/domain/readiness.ts";
import type { DiffFile, Observation, Policy } from "../../src/domain/types.ts";

export const HEAD = "a".repeat(40);
export const BASE = "b".repeat(40);
export const COMMIT = "c".repeat(40);
export const TREE = "d".repeat(40);

export const policy: Policy = {
  version: "test-1",
  allowedPaths: ["src/", "tests/"],
  maxFiles: 3,
  maxChangedLines: 60,
  maxAttempts: 2,
  branchPrefix: "nightwatch/",
  requiredChecks: [{ name: "build", appSlug: "github-actions" }],
  localCommands: [{ name: "unit", argv: ["node", "--test"], timeoutMs: 60_000 }]
};

export function observation(overrides: Partial<Observation["pull"]> = {}, changedPaths = ["src/money.js"]): Observation {
  return {
    repoId: "1",
    repo: "owner/repo",
    pull: {
      number: 7,
      title: "Add discount",
      body: "",
      url: "https://example.invalid/pr/7",
      state: "open",
      draft: false,
      headRef: "feature/discount",
      headSha: HEAD,
      headRepoId: "1",
      baseRef: "main",
      baseSha: BASE,
      ...overrides
    },
    changedPaths,
    failingChecks: [
      { name: "build", sha: HEAD, status: "completed", conclusion: "failure", appSlug: "github-actions", url: "", summary: "" }
    ],
    findings: []
  };
}

export function diffFile(overrides: Partial<DiffFile> = {}): DiffFile {
  return {
    path: "src/money.js",
    status: "modified",
    additions: 2,
    deletions: 1,
    binary: false,
    oldMode: "100644",
    newMode: "100644",
    addedLines: ["  return total;"],
    ...overrides
  };
}

export function readinessInput(overrides: Partial<ReadinessInput> = {}): ReadinessInput {
  return {
    mode: "live",
    source: { headSha: HEAD, baseSha: BASE },
    current: { headSha: HEAD, baseSha: BASE },
    worker: { worker: "tirion", outcome: "completed", sessionId: "s1", summary: "", durationMs: 1 },
    patchAdmitted: true,
    candidate: {
      treeSha: TREE,
      commitSha: COMMIT,
      expectedBaseRef: "main",
      pull: { open: true, headSha: COMMIT, baseRef: "main", markerPresent: true }
    },
    localChecks: [{ name: "unit", status: "passed", exitCode: 0, durationMs: 1, treeSha: TREE, outputTail: "" }],
    requiredLocalChecks: ["unit"],
    requiredChecks: policy.requiredChecks,
    checks: [
      { name: "build", sha: COMMIT, status: "completed", conclusion: "success", appSlug: "github-actions", url: "", summary: "" }
    ],
    sonar: { status: "OK", prNumber: 8, sha: COMMIT, conditions: [], reason: "passed", observedAt: "2026-01-01T00:00:00Z" },
    unresolvedEffect: false,
    ...overrides
  };
}
