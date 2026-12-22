/** Real adapters against a fake network. This tests our handling, not the services. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GitHubRest } from "../../src/adapters/github.ts";
import type { Fetch } from "../../src/adapters/http.ts";
import { UpstreamError } from "../../src/adapters/ports.ts";
import { SonarCloud } from "../../src/adapters/sonar.ts";
import { readResult, tirionArgs } from "../../src/adapters/tirion.ts";

interface Call {
  method: string;
  url: URL;
}

function fake(answer: (call: Call, index: number) => [number, unknown, Record<string, string>?]) {
  const calls: Call[] = [];
  const fetcher: Fetch = async (input, init) => {
    const call = { method: init?.method ?? "GET", url: new URL(String(input)) };
    calls.push(call);
    const [status, body, headers] = answer(call, calls.length - 1);
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  };
  return { calls, fetcher };
}

const pull = (number: number, repo: { id: number } | null = { id: 1 }) => ({
  number,
  title: "t",
  body: null,
  html_url: "https://example.invalid",
  state: "open",
  head: { ref: "feature", sha: "a".repeat(40), repo },
  base: { ref: "main", sha: "b".repeat(40) }
});

const github = (fetcher: Fetch) => new GitHubRest("test-token", { fetch: fetcher, retryDelayMs: 1 });

describe("GitHub adapter", () => {
  test("reads every page and marks a deleted fork as foreign", async () => {
    const { calls, fetcher } = fake((call) => [
      200,
      call.url.searchParams.get("page") === "1" ? Array.from({ length: 100 }, (_, i) => pull(i + 1)) : [pull(101, null)]
    ]);
    const pulls = await github(fetcher).listOpenPulls("o/r");
    assert.equal(pulls.length, 101);
    assert.equal(pulls.at(-1)?.headRepoId, "deleted");
    assert.equal(calls.length, 2);
  });

  test("retries a rate-limited read but never a write", async () => {
    const reads = fake((_call, index) =>
      index === 0 ? [403, "limit", { "x-ratelimit-remaining": "0" }] : [200, { object: { sha: "c".repeat(40) } }]
    );
    assert.equal(await github(reads.fetcher).getBranchSha("o/r", "main"), "c".repeat(40));
    assert.equal(reads.calls.length, 2);

    const writes = fake(() => [502, "bad gateway"]);
    await assert.rejects(
      github(writes.fetcher).createPull("o/r", { head: "h", base: "main", title: "t", body: "b" }),
      (error: UpstreamError) => error.category === "unavailable" && error.retryable
    );
    assert.equal(writes.calls.length, 1);
  });

  test("types failures", async () => {
    const cases: Array<[number, string]> = [
      [401, "unauthorized"],
      [403, "unauthorized"],
      [422, "rejected"]
    ];
    for (const [status, category] of cases) {
      await assert.rejects(
        github(fake(() => [status, "no"]).fetcher).getRepo("o/r"),
        (error: UpstreamError) => error.category === category && !error.retryable
      );
    }
    await assert.rejects(github(fake(() => [200, "<html>"]).fetcher).getRepo("o/r"), /did not return JSON/);
    await assert.rejects(github(fake(() => [200, {}]).fetcher).getRepo("o/r"), (e: UpstreamError) => e.category === "malformed");
    await assert.rejects(github(fake(() => [200, []]).fetcher).getRepo("../etc"), /owner\/name/);
  });

  test("returns null for a missing branch and refuses a cut-off check list", async () => {
    assert.equal(await github(fake(() => [404, "no"]).fetcher).getBranchSha("o/r", "gone"), null);
    await assert.rejects(github(fake(() => [200, { total_count: 101, check_runs: [] }]).fetcher).listCheckRuns("o/r", "x"), /Too many/);
  });
});

const SHA = "a".repeat(40);
const gate = (status: string, condition: string) => ({
  projectStatus: { status, conditions: [{ metricKey: "new_coverage", status: condition }] }
});
const analysed = (sha: string) => ({ pullRequests: [{ key: "8", commit: { sha } }] });

function sonar(shas: string[], status = gate("OK", "OK")) {
  let lists = 0;
  const { fetcher } = fake((call) =>
    call.url.pathname.endsWith("/list") ? [200, analysed(shas[lists++] ?? shas.at(-1)!)] : [200, status]
  );
  return new SonarCloud("test-token", { fetch: fetcher, retryDelayMs: 1 });
}

describe("SonarQube adapter", () => {
  test("accepts a gate only for the expected commit, read before and after", async () => {
    const ok = await sonar([SHA]).verdict("p", 8, SHA);
    assert.deepEqual([ok.status, ok.sha], ["OK", SHA]);
    const older = await sonar(["b".repeat(40)]).verdict("p", 8, SHA);
    assert.deepEqual([older.status, older.sha], ["PENDING", null]);
    const changed = await sonar([SHA, "b".repeat(40)]).verdict("p", 8, SHA);
    assert.deepEqual([changed.status, changed.sha], ["PENDING", null]);
  });

  test("reports a failed or unrecognised gate", async () => {
    const failed = await sonar([SHA], gate("ERROR", "ERROR")).verdict("p", 8, SHA);
    assert.equal(failed.status, "ERROR");
    assert.match(failed.reason, /new_coverage/);
    assert.equal((await sonar([SHA], gate("NONE", "OK")).verdict("p", 8, SHA)).status, "UNKNOWN");
  });

  test("is unknown, never passed, when the service fails", async () => {
    const down = new SonarCloud("test-token", { fetch: fake(() => [500, "down"]).fetcher, retryDelayMs: 1 });
    assert.equal((await down.verdict("p", 8, SHA)).status, "UNKNOWN");
  });

  test("maps issues to findings", async () => {
    const issue = { key: "k", rule: "r", component: "proj:src/a.js", line: 3, message: "m" };
    const client = new SonarCloud("test-token", { fetch: fake(() => [200, { issues: [issue] }]).fetcher });
    assert.deepEqual(await client.findings("proj", 8), [{ id: "k", rule: "r", file: "src/a.js", line: 3, message: "m" }]);
  });
});

describe("Tirion adapter", () => {
  const record = (extra: object = {}) =>
    JSON.stringify({
      schema_version: 1,
      exit_code: 0,
      outcome: { status: "completed" },
      final_text: "Fixed the discount.",
      sandbox_degraded: false,
      approval_bypass: false,
      ...extra
    });

  test("runs headless, sandboxed, without subagents", () => {
    const args = tirionArgs({ maxModelRequests: 5, timeoutSeconds: 60 }).join(" ");
    assert.match(args, /--shell-sandbox required/);
    assert.match(args, /--prompt-permission-mode fail-on-ask/);
    assert.match(args, /--no-subagents/);
    assert.match(args, /--allow-network=deny/);
  });

  test("counts a run as completed only on a clean, confined success", () => {
    assert.equal(readResult(record(), 0).summary, "Fixed the discount.");
    assert.equal(readResult(record(), 0).outcome, "completed");
    for (const status of ["incomplete", "cancelled", "something_new"]) {
      assert.equal(readResult(record({ outcome: { status } }), 0).outcome, "failed", status);
    }
    assert.equal(readResult(record(), 1).outcome, "failed");
    assert.equal(readResult(record({ outcome: { status: "failed" }, error: "no provider" }), 0).summary, "no provider");
    assert.equal(readResult(record({ sandbox_degraded: true }), 0).outcome, "failed");
    assert.equal(readResult(record({ approval_bypass: true }), 0).outcome, "failed");
    assert.equal(readResult("not json", 0).outcome, "failed");
    assert.equal(readResult("{}", 0).outcome, "failed");
  });
});
