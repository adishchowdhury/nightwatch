import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { evaluateReadiness, type ReadinessInput } from "../../src/domain/readiness.ts";
import { COMMIT, HEAD, readinessInput } from "../helpers/fixtures.ts";

const good = readinessInput();
const other = "e".repeat(40);

function expectStatus(overrides: Partial<ReadinessInput>, status: string, code: string): void {
  const result = evaluateReadiness(readinessInput(overrides));
  assert.equal(result.status, status, code);
  assert.ok(result.reasons.some((reason) => reason.code === code), `${code} not in ${JSON.stringify(result.reasons)}`);
  assert.equal(result.factsPassed, false);
}

describe("readiness", () => {
  test("is ready only when every fact holds", () => {
    assert.deepEqual(evaluateReadiness(good), { status: "ready", factsPassed: true, reasons: [] });
  });

  test("never calls sample data ready", () => {
    const result = evaluateReadiness(readinessInput({ mode: "sample" }));
    assert.equal(result.status, "unknown");
    assert.equal(result.factsPassed, true);
  });

  test("goes stale when the source moves", () => {
    expectStatus({ current: { headSha: other, baseSha: good.current.baseSha } }, "stale", "source_head_moved");
    expectStatus({ current: { headSha: HEAD, baseSha: other } }, "stale", "base_moved");
    expectStatus({ current: { headSha: null, baseSha: null } }, "unknown", "source_unreadable");
  });

  test("waits without a candidate and blocks a wrong one", () => {
    expectStatus({ candidate: null }, "stale", "local_check_other_tree");
    const candidate = good.candidate!;
    expectStatus({ candidate: { ...candidate, pull: null } }, "waiting", "no_candidate_pr");
    const pull = candidate.pull!;
    expectStatus({ candidate: { ...candidate, pull: { ...pull, open: false } } }, "blocked", "candidate_closed");
    expectStatus({ candidate: { ...candidate, pull: { ...pull, headSha: other } } }, "stale", "candidate_head_moved");
    expectStatus({ candidate: { ...candidate, pull: { ...pull, baseRef: "dev" } } }, "blocked", "candidate_base_wrong");
    expectStatus({ candidate: { ...candidate, pull: { ...pull, markerPresent: false } } }, "blocked", "marker_missing");
  });

  test("requires a completed worker, an admitted patch and local checks on the same tree", () => {
    expectStatus({ worker: null }, "blocked", "worker_incomplete");
    expectStatus({ patchAdmitted: false }, "blocked", "patch_not_admitted");
    expectStatus({ requiredLocalChecks: [] }, "unknown", "no_local_checks_configured");
    expectStatus({ localChecks: [] }, "unknown", "local_check_missing");
    const check = good.localChecks[0]!;
    expectStatus({ localChecks: [{ ...check, treeSha: other }] }, "stale", "local_check_other_tree");
    expectStatus({ localChecks: [{ ...check, status: "failed" }] }, "blocked", "local_check_failed");
  });

  test("requires each GitHub check on the candidate commit from the expected app", () => {
    const check = good.checks[0]!;
    expectStatus({ requiredChecks: [] }, "unknown", "no_required_checks_configured");
    expectStatus({ checks: [] }, "waiting", "check_not_reported");
    expectStatus({ checks: [{ ...check, sha: HEAD }] }, "waiting", "check_not_reported");
    expectStatus({ checks: [{ ...check, appSlug: "someone-else" }] }, "waiting", "check_not_reported");
    expectStatus({ checks: [{ ...check, status: "in_progress", conclusion: null }] }, "waiting", "check_running");
    for (const conclusion of ["failure", "neutral", "skipped", null]) {
      expectStatus({ checks: [{ ...check, conclusion }] }, "blocked", "check_failed");
    }
  });

  test("requires a passing gate tied to the candidate commit", () => {
    const sonar = good.sonar!;
    expectStatus({ sonar: null }, "waiting", "sonar_not_read");
    expectStatus({ sonar: { ...sonar, status: "PENDING" } }, "waiting", "sonar_pending");
    expectStatus({ sonar: { ...sonar, status: "UNKNOWN" } }, "unknown", "sonar_unknown");
    expectStatus({ sonar: { ...sonar, sha: null } }, "unknown", "sonar_other_commit");
    expectStatus({ sonar: { ...sonar, sha: HEAD } }, "unknown", "sonar_other_commit");
    expectStatus({ sonar: { ...sonar, sha: COMMIT, status: "ERROR" } }, "blocked", "quality_gate_failed");
  });

  test("blocks while an external effect is unconfirmed", () => {
    expectStatus({ unresolvedEffect: true }, "blocked", "unresolved_effect");
  });
});
