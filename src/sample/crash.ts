/**
 * SAMPLE MODE ONLY. Runs a shift in a child process that kills itself with SIGKILL at a chosen
 * point, resumes it from disk, and reports how often each thing happened.
 */
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Boundary } from "../engine/deps.ts";
import { tick } from "../engine/shift.ts";
import { createWorld, FIXED_SOURCE, openSample, sampleBranches, samplePulls, ScriptedWorker } from "./world.ts";

export const BOUNDARIES: readonly Boundary[] = ["repair_unrecorded", "branch_pushed", "pull_created"];

function countingWorker(dir: string): ScriptedWorker {
  return new ScriptedWorker((workspace) => {
    appendFileSync(join(dir, "worker.log"), "invoked\n");
    writeFileSync(join(workspace, "src/money.js"), FIXED_SOURCE);
  });
}

export interface CrashOutcome {
  killedAt: Boundary;
  signal: string;
  status: string;
  workerInvocations: number;
  candidateBranches: number;
  candidatePulls: number;
  performed: string[];
  reconciled: string[];
}

export async function killAndResume(boundary: Boundary): Promise<CrashOutcome> {
  const dir = mkdtempSync(join(tmpdir(), "nightwatch-crash-"));
  createWorld(dir);
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", fileURLToPath(import.meta.url), dir, boundary], {
    stdio: ["ignore", "ignore", "inherit"]
  });
  const signal = await new Promise<string>((resolve) => child.once("exit", (code, sig) => resolve(sig ?? `exit ${code}`)));

  const deps = openSample(dir, { worker: countingWorker(dir) });
  deps.store.record(deps.run.runId, null, "run.resumed", { after: signal });
  await tick(deps);
  await tick(deps);

  const task = deps.store.listTasks(deps.run.runId)[0]!;
  const keys = (type: string) =>
    deps.store
      .events(deps.run.runId)
      .filter((event) => event.type === type)
      .map((event) => (event.payload as { key: string }).key.split(":")[0]!);
  const log = join(dir, "worker.log");
  const outcome: CrashOutcome = {
    killedAt: boundary,
    signal,
    status: task.status,
    workerInvocations: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").length : 0,
    candidateBranches: sampleBranches(dir).filter((branch) => branch.startsWith("nightwatch/")).length,
    candidatePulls: samplePulls(dir).length - 1,
    performed: keys("effect.performed"),
    reconciled: keys("effect.reconciled")
  };
  deps.store.close();
  return outcome;
}

/** The child: runs one tick and pulls its own plug at the chosen point. */
async function runUntilKilled(dir: string, boundary: string): Promise<void> {
  const deps = openSample(dir, {
    worker: countingWorker(dir),
    onBoundary: async (reached) => {
      if (reached !== boundary) return;
      process.kill(process.pid, "SIGKILL");
      await new Promise(() => {});
    }
  });
  await tick(deps);
  throw new Error(`The shift never reached ${boundary}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, boundary] = process.argv.slice(2);
  if (!dir || !boundary) throw new Error("usage: crash.ts <dir> <boundary>");
  await runUntilKilled(dir, boundary);
}
