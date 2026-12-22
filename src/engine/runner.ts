/** The long-running loop: one runner per state directory, ticking until told to stop. */
import { hostname } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import type { Deps } from "./deps.ts";
import { tick } from "./shift.ts";

const LEASE = "runner";
const LEASE_MS = 60_000;

export function leaseOwner(pid: number = process.pid): string {
  return `${hostname()}:${pid}`;
}

/** True only for a holder on this machine whose process no longer exists. */
export function holderIsGone(holder: string): boolean {
  const split = holder.lastIndexOf(":");
  if (holder.slice(0, split) !== hostname()) return false;
  const pid = Number(holder.slice(split + 1));
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

export interface LoopOptions {
  /** Stop after this long. Undefined runs until signalled. */
  minutes?: number;
  once?: boolean;
  signal?: AbortSignal;
}

export async function runLoop(deps: Deps, options: LoopOptions = {}): Promise<void> {
  const { store, run } = deps;
  const owner = leaseOwner();
  if (!store.acquireLease(LEASE, owner, LEASE_MS, holderIsGone)) {
    throw new Error("Another runner holds this state directory");
  }
  // A worker call can outlast the lease, so it is renewed on a timer, not per tick.
  // It also records that the process is alive while a long call holds up the tick.
  const heartbeat = setInterval(() => {
    store.acquireLease(LEASE, owner, LEASE_MS);
    store.record(run.runId, null, "heartbeat", { busy: true });
  }, LEASE_MS / 3);
  const deadline = options.minutes === undefined ? Infinity : deps.now().getTime() + options.minutes * 60_000;
  try {
    while (!options.signal?.aborted) {
      await tick(deps);
      if (options.once || deps.now().getTime() >= deadline) break;
      try {
        await sleep(deps.config.pollSeconds * 1000, undefined, { signal: options.signal });
      } catch (error) {
        if (!options.signal?.aborted) throw error;
      }
    }
    store.record(run.runId, null, "run.stopped", { reason: options.signal?.aborted ? "signal" : "finished" });
  } finally {
    clearInterval(heartbeat);
    store.releaseLease(LEASE, owner);
  }
}
