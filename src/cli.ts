/** npm run preflight | npm run runner -- start|resume|status|evidence */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { GitHubRest } from "./adapters/github.ts";
import { SonarCloud } from "./adapters/sonar.ts";
import { TirionWorker } from "./adapters/tirion.ts";
import { GitWorkspaces } from "./adapters/workspace.ts";
import { loadConfig, type Config } from "./engine/config.ts";
import type { Deps } from "./engine/deps.ts";
import { preflight } from "./engine/preflight.ts";
import { report, writeEvidence } from "./engine/report.ts";
import { runLoop } from "./engine/runner.ts";
import { Store, type Run } from "./storage/store.ts";

const USAGE = `usage: cli.ts <preflight|start|resume|status|evidence> [--config nightwatch.config.json]
  start     begin a new shift (--new to start another one in the same state directory)
  resume    continue the latest shift
  --once    run a single tick        --minutes N   stop after N minutes
  --out     evidence directory (default runs)`;

function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function liveDeps(config: Config, store: Store, run: Run): Deps {
  const githubToken = need("GITHUB_TOKEN");
  return {
    store,
    run,
    config,
    github: new GitHubRest(githubToken),
    sonar: new SonarCloud(need("SONAR_TOKEN")),
    worker: new TirionWorker({
      binary: config.worker.binary,
      maxModelRequests: config.worker.maxModelRequests,
      timeoutSeconds: config.worker.timeoutMinutes * 60,
      home: need("HOME"),
      passEnv: config.worker.passEnv
    }),
    workspaces: new GitWorkspaces(join(config.stateDir, "work"), {
      url: `https://github.com/${config.repo.fullName}.git`,
      token: githubToken
    }),
    stateDir: config.stateDir,
    now: () => new Date()
  };
}

function shiftId(now: Date): string {
  return `shift-${now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}`;
}

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      config: { type: "string", default: "nightwatch.config.json" },
      once: { type: "boolean", default: false },
      new: { type: "boolean", default: false },
      minutes: { type: "string" },
      out: { type: "string", default: "runs" }
    }
  });
  const command = positionals[0];
  if (!["preflight", "start", "resume", "status", "evidence"].includes(command ?? "")) {
    console.error(USAGE);
    return 2;
  }
  const config = loadConfig(values.config);

  if (command === "preflight") {
    const findings = await preflight(config, process.env);
    for (const finding of findings) console.log(`${finding.level.padEnd(8)}${finding.name.padEnd(19)}${finding.detail}`);
    return findings.some((finding) => finding.level === "fail") ? 1 : 0;
  }

  const minutes = values.minutes === undefined ? undefined : Number(values.minutes);
  if (minutes !== undefined && !(minutes > 0)) throw new Error("--minutes must be a positive number");
  mkdirSync(config.stateDir, { recursive: true });
  const store = new Store(join(config.stateDir, "ledger.db"));
  try {
    const latest = store.latestRun();
    if (command === "status" || command === "evidence") {
      if (!latest) throw new Error("No shift has been started in this state directory");
      console.log(command === "status" ? report(store, latest) : writeEvidence(store, latest, values.out));
      return 0;
    }
    let run = latest;
    if (command === "start") {
      if (latest && !values.new) throw new Error(`Shift ${latest.runId} exists. Use resume, or start --new`);
      run = store.createRun(shiftId(new Date()), "live");
    }
    if (!run) throw new Error("There is no shift to resume");
    if (run.mode !== "live") throw new Error(`Shift ${run.runId} holds ${run.mode} data and cannot be run live`);
    const deps = liveDeps(config, store, run);
    if (command === "resume") {
      const clean = store.events(run.runId).at(-1)?.type === "run.stopped";
      store.record(run.runId, null, "run.resumed", { after: clean ? "a clean stop" : "an interruption" });
    }
    const stop = new AbortController();
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());
    console.log(`${command} ${run.runId}: watching ${config.repo.fullName} every ${config.pollSeconds}s`);
    await runLoop(deps, { once: values.once, minutes, signal: stop.signal });
    return 0;
  } finally {
    store.close();
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith("cli.ts")) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
