import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, test } from "node:test";
import { main } from "../../src/cli.ts";
import { parseConfig } from "../../src/engine/config.ts";
import { preflight } from "../../src/engine/preflight.ts";
import { holderIsGone, leaseOwner, runLoop } from "../../src/engine/runner.ts";
import { createWorld, openSample, sampleConfig } from "../../src/sample/world.ts";

const dirs: string[] = [];
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "nightwatch-runner-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("configuration", () => {
  const valid = () => JSON.parse(JSON.stringify(sampleConfig("/tmp/x"))) as Record<string, never>;

  test("refuses unknown keys, unowned repositories and credentials for the worker", () => {
    assert.throws(() => parseConfig({ ...valid(), extra: 1 }), /Invalid configuration/);
    const unowned = sampleConfig("/tmp/x") as unknown as { repo: { ownedFixture: boolean } };
    unowned.repo.ownedFixture = false;
    assert.throws(() => parseConfig(unowned), /ownedFixture/);
    for (const name of ["GITHUB_TOKEN", "GH_TOKEN", "SONAR_TOKEN"]) {
      const config = sampleConfig("/tmp/x");
      config.worker.passEnv = [name];
      assert.throws(() => parseConfig(config), /must not hand repository credentials/);
    }
  });
});

describe("the runner", () => {
  test("lets one runner hold the state, and takes over from a dead one", async () => {
    const dir = temp();
    createWorld(dir);
    const deps = openSample(dir);
    assert.ok(deps.store.acquireLease("runner", `${hostname()}:1`, 60_000));
    await assert.rejects(runLoop(deps, { once: true }), /Another runner/);
    deps.store.releaseLease("runner", `${hostname()}:1`);
    // No process can have this id on Linux, so its holder is gone.
    assert.ok(deps.store.acquireLease("runner", `${hostname()}:99999999`, 60_000));
    await runLoop(deps, { once: true });
    assert.equal(deps.store.events(deps.run.runId).at(-1)?.type, "run.stopped");
  });

  test("treats a live or foreign holder as present", () => {
    assert.equal(holderIsGone(leaseOwner()), false);
    assert.equal(holderIsGone("another-host:99999999"), false);
  });

  test("stops when signalled", async () => {
    const dir = temp();
    createWorld(dir);
    const deps = openSample(dir);
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 100);
    await runLoop(deps, { signal: stop.signal });
    assert.deepEqual(deps.store.events(deps.run.runId).at(-1)?.payload, { reason: "signal" });
  });
});

describe("preflight and command line", () => {
  test("fails, without touching the network, when tokens are missing", async () => {
    const findings = await preflight(sampleConfig("/tmp/x"), {}, async () => assert.fail("no request expected"));
    const failed = findings.filter((finding) => finding.level === "fail").map((finding) => finding.name);
    assert.ok(failed.includes("github"));
    assert.ok(failed.includes("sonarqube"));
    assert.ok(findings.some((finding) => finding.level === "unknown"));
  });

  test("reports a stored shift and refuses to run sample data live", async (context) => {
    const dir = temp();
    createWorld(dir);
    const deps = openSample(dir);
    await runLoop(deps, { once: true });
    deps.store.close();
    const config = join(dir, "config.json");
    writeFileSync(config, JSON.stringify(deps.config));
    const lines: string[] = [];
    context.mock.method(console, "log", (line: string) => lines.push(line));
    context.mock.method(console, "error", () => {});
    assert.equal(await main(["status", "--config", config]), 0);
    assert.match(lines.join("\n"), /not evidence of a real run/);
    assert.equal(await main(["evidence", "--config", config, "--out", join(dir, "runs")]), 0);
    await assert.rejects(main(["resume", "--config", config]), /cannot be run live/);
    await assert.rejects(main(["start", "--config", config]), /Use resume/);
    assert.equal(await main(["nonsense"]), 2);
  });
});
