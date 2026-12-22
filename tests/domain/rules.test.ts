import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { attemptId, candidateBranch, pullMarker, taskId } from "../../src/domain/identity.ts";
import { admitPatch, admitSource, pathViolation } from "../../src/domain/policy.ts";
import { redact, redactedJson, tail } from "../../src/domain/redact.ts";
import { alreadyPast, canTransition } from "../../src/domain/transitions.ts";
import { diffFile, HEAD, observation, policy } from "../helpers/fixtures.ts";

describe("identity", () => {
  test("a task id is stable and changes with the source head", () => {
    assert.equal(taskId("1", 7, HEAD), taskId("1", 7, HEAD));
    assert.notEqual(taskId("1", 7, HEAD), taskId("1", 7, "e".repeat(40)));
    assert.notEqual(taskId("1", 7, HEAD), taskId("2", 7, HEAD));
  });

  test("attempt, branch and marker derive from the task", () => {
    const id = taskId("1", 7, HEAD);
    assert.equal(attemptId(id, 2), `${id}-a2`);
    assert.equal(candidateBranch("nightwatch/", 7, id, 2), `nightwatch/pr-7-${id.slice(0, 8)}-a2`);
    assert.match(pullMarker(id), new RegExp(id));
  });
});

describe("source admission", () => {
  test("admits an in-scope failed pull request", () => {
    assert.equal(admitSource(observation(), policy).decision, "admit");
  });

  test("denies a workflow change", () => {
    const result = admitSource(observation({}, [".github/workflows/ci.yml"]), policy);
    assert.equal(result.decision, "deny");
    assert.equal(result.reasons[0]?.code, "hidden_or_repo_config");
  });

  test("denies a fork", () => {
    const result = admitSource(observation({ headRepoId: "99" }), policy);
    assert.equal(result.reasons[0]?.code, "fork");
  });

  test("ignores its own candidate branches, closed pull requests and green pull requests", () => {
    assert.equal(admitSource(observation({ headRef: "nightwatch/pr-7-abc" }), policy).decision, "ignore");
    assert.equal(admitSource(observation({ state: "closed" }), policy).decision, "ignore");
    assert.equal(admitSource({ ...observation(), failingChecks: [] }, policy).decision, "ignore");
  });

  test("names why each protected path is refused", () => {
    const cases: Array<[string, string]> = [
      ["../etc/passwd", "unsafe_path"],
      ["-rf", "unsafe_path"],
      ["package-lock.json", "dependency_file"],
      ["sonar-project.properties", "tooling_config"],
      ["src/auth/login.js", "security_sensitive"],
      ["Dockerfile", "infrastructure"],
      ["docs/readme.md", "outside_allowed_paths"]
    ];
    for (const [path, code] of cases) assert.equal(pathViolation(path, policy)?.code, code, path);
    assert.equal(pathViolation("src/money.js", policy), null);
  });
});

describe("patch admission", () => {
  const codes = (files: Parameters<typeof admitPatch>[0]) => admitPatch(files, policy).reasons.map((reason) => reason.code);

  test("admits a small source change and a new test", () => {
    const added = diffFile({ path: "tests/money-extra.test.js", status: "added", oldMode: "000000" });
    assert.deepEqual(admitPatch([diffFile(), added], policy), { admitted: true, reasons: [] });
  });

  test("refuses to delete or edit an existing test", () => {
    assert.deepEqual(codes([diffFile({ path: "tests/money.test.js", status: "deleted", newMode: "000000" })]), ["test_deleted"]);
    assert.deepEqual(codes([diffFile({ path: "tests/money.test.js" })]), ["existing_test_modified"]);
  });

  test("refuses suppressions", () => {
    for (const line of ["test.skip('x', f)", "// NOSONAR", "// eslint-disable-next-line", "{ todo: true }", "// @ts-ignore"]) {
      assert.deepEqual(codes([diffFile({ addedLines: [line] })]), ["suppression_added"], line);
    }
  });

  test("refuses empty, large, binary, linked and mode-changed patches", () => {
    assert.deepEqual(codes([]), ["empty_patch"]);
    assert.ok(codes([diffFile({ additions: 100 })]).includes("too_many_lines"));
    assert.ok(codes([diffFile(), diffFile(), diffFile(), diffFile()]).includes("too_many_files"));
    assert.ok(codes([diffFile({ binary: true })]).includes("binary_file"));
    assert.ok(codes([diffFile({ newMode: "120000", status: "type_changed" })]).includes("special_file_mode"));
    assert.ok(codes([diffFile({ newMode: "100755" })]).includes("mode_changed"));
    assert.ok(codes([diffFile({ status: "deleted", newMode: "000000" })]).includes("file_deleted"));
  });
});

describe("transitions", () => {
  test("follows the path one step at a time", () => {
    assert.ok(canTransition("DISCOVERED", "SCOPING"));
    assert.ok(canTransition("WAITING_GATE", "READY_FOR_REVIEW"));
    assert.ok(!canTransition("QUEUED", "PUBLISHED"));
    assert.ok(!canTransition("REPAIRING", "READY_FOR_REVIEW"));
  });

  test("terminal states stay terminal and ready can only go stale", () => {
    assert.ok(!canTransition("DENIED", "QUEUED"));
    assert.ok(canTransition("READY_FOR_REVIEW", "STALE"));
    assert.ok(!canTransition("READY_FOR_REVIEW", "FAILED"));
  });

  test("retry starts a new workspace", () => {
    assert.ok(canTransition("LOCAL_VERIFY", "RETRY_QUEUED"));
    assert.ok(canTransition("RETRY_QUEUED", "WORKSPACE_READY"));
    assert.ok(!canTransition("REPAIRING", "RETRY_QUEUED"));
  });

  test("a re-run step is recognised as already done", () => {
    assert.ok(alreadyPast("PUBLISHED", "REPAIRING"));
    assert.ok(!alreadyPast("QUEUED", "REPAIRING"));
    assert.ok(!alreadyPast("DENIED", "REPAIRING"));
  });
});

describe("redaction", () => {
  test("removes credentials and known secrets", () => {
    // Built at run time so that no credential-shaped literal is committed.
    const token = ["ghp", "x".repeat(36)].join("_");
    const text = `token ${token} Authorization: Bearer abc.def https://u:p@host/x?token=1 known-secret-value`;
    const clean = redact(text, ["known-secret-value"]);
    assert.ok(!clean.includes(token));
    assert.ok(!clean.includes("abc.def"));
    assert.ok(!clean.includes("u:p@"));
    assert.ok(!clean.includes("token=1"));
    assert.ok(!clean.includes("known-secret-value"));
  });

  test("redacts before cutting", () => {
    const secret = "s".repeat(40);
    assert.ok(!tail(`${secret} end`, 10, [secret]).includes("sss"));
  });
});

describe("stored JSON", () => {
  test("stays readable when a value looks like a credential", () => {
    const value = {
      header: "Authorization: Bearer abc.def.ghi",
      link: "https://example.com/a?token=123",
      pair: ["https://example.com", "someone@example.com"]
    };
    const stored = JSON.parse(redactedJson(value)) as typeof value;
    assert.equal(stored.header, "Authorization: [redacted]");
    assert.deepEqual(stored.pair, value.pair);
    assert.ok(!stored.link.includes("123"));
  });
});
