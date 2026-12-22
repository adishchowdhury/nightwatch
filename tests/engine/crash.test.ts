/** A real SIGKILL at the worst moments, then a resume from disk. Sample stand-ins. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { killAndResume } from "../../src/sample/crash.ts";

describe("pulling the plug", () => {
  test("a repair with no receipt is thrown away and invoked again", async () => {
    const outcome = await killAndResume("repair_unrecorded");
    assert.equal(outcome.signal, "SIGKILL");
    assert.equal(outcome.status, "WAITING_GATE");
    // An unfinished call costs a second invocation; only recorded work is never repeated.
    assert.equal(outcome.workerInvocations, 2);
    assert.equal(outcome.candidateBranches, 1);
    assert.equal(outcome.candidatePulls, 1);
  });

  test("a push without a receipt is found on the remote, not repeated", async () => {
    const outcome = await killAndResume("branch_pushed");
    assert.equal(outcome.signal, "SIGKILL");
    assert.equal(outcome.status, "WAITING_GATE");
    assert.equal(outcome.workerInvocations, 1);
    assert.equal(outcome.candidateBranches, 1);
    assert.equal(outcome.candidatePulls, 1);
    assert.ok(outcome.reconciled.includes("push"), outcome.reconciled.join());
    assert.ok(!outcome.performed.includes("push"), outcome.performed.join());
    assert.equal(outcome.performed.filter((kind) => kind === "commit").length, 1);
  });

  test("a pull request without a receipt is found, not opened twice", async () => {
    const outcome = await killAndResume("pull_created");
    assert.equal(outcome.signal, "SIGKILL");
    assert.equal(outcome.status, "WAITING_GATE");
    assert.equal(outcome.workerInvocations, 1);
    assert.equal(outcome.candidatePulls, 1);
    assert.ok(outcome.reconciled.includes("pull"), outcome.reconciled.join());
    assert.ok(!outcome.performed.includes("pull"), outcome.performed.join());
  });
});
