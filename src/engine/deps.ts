import type { GitHubPort, SonarPort, WorkerPort } from "../adapters/ports.ts";
import type { GitWorkspaces } from "../adapters/workspace.ts";
import type { Run, Store, Task } from "../storage/store.ts";
import type { Config } from "./config.ts";

export type Boundary = "repair_unrecorded" | "branch_pushed" | "pull_created";

export interface Deps {
  store: Store;
  run: Run;
  config: Config;
  github: GitHubPort;
  sonar: SonarPort;
  worker: WorkerPort;
  workspaces: GitWorkspaces;
  /** Where Omega checkpoints and the tool journal live. */
  stateDir: string;
  now: () => Date;
  /** Fires right after an external effect and before its receipt: where a crash hurts most. */
  onBoundary?: (boundary: Boundary) => void | Promise<void>;
}

/** Starts another attempt, or gives up when the budget is spent. */
export function retryOrExhaust(deps: Deps, task: Task, why: string): Task {
  if (task.attempt >= deps.config.repo.policy.maxAttempts) {
    return deps.store.transition(task.taskId, "EXHAUSTED", { data: { note: why }, detail: why });
  }
  return deps.store.transition(task.taskId, "RETRY_QUEUED", {
    attempt: task.attempt + 1,
    data: { note: why, candidate: null, worker: null, patch: undefined, localChecks: [], readiness: undefined },
    detail: why
  });
}
