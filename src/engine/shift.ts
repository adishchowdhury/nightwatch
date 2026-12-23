/** One tick of a shift: find failed pull requests, advance their tasks, re-check candidates. */
import { UpstreamError } from "../adapters/ports.ts";
import { pullMarker, taskId } from "../domain/identity.ts";
import { admitSource } from "../domain/policy.ts";
import { evaluateReadiness, type Readiness, type ReadinessInput } from "../domain/readiness.ts";
import { TERMINAL } from "../domain/transitions.ts";
import type { Finding, Observation, PullSummary, TaskStatus } from "../domain/types.ts";
import type { Task } from "../storage/store.ts";
import { runAttempt } from "./attempt.ts";
import { retryOrExhaust, type Deps } from "./deps.ts";

/** A task that fails this many ticks in a row stops retrying and waits for a person. */
const MAX_ERROR_STREAK = 5;
const FAILED_CONCLUSIONS = new Set(["failure", "timed_out"]);
const ATTEMPT_STATES: ReadonlySet<TaskStatus> = new Set<TaskStatus>([
  "QUEUED",
  "RETRY_QUEUED",
  "WORKSPACE_READY",
  "REPAIRING",
  "PATCH_RECORDED",
  "LOCAL_VERIFY",
  "PUBLISH_INTENT",
  "PUBLISHED"
]);

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function observe(deps: Deps, repoId: string, pull: PullSummary): Promise<Observation> {
  const repo = deps.config.repo.fullName;
  const checks = await deps.github.listCheckRuns(repo, pull.headSha);
  const failingChecks = checks.filter(
    (check) => check.status === "completed" && FAILED_CONCLUSIONS.has(check.conclusion ?? "")
  );
  // The pull request's recorded base can lag behind the branch, so read the branch itself.
  const baseSha = await deps.github.getBranchSha(repo, pull.baseRef);
  if (!baseSha) throw new UpstreamError("not_found", `Base branch ${pull.baseRef} does not exist`);
  let findings: Finding[] = [];
  let changedPaths: string[] = [];
  if (failingChecks.length > 0) {
    changedPaths = await deps.github.listChangedPaths(repo, pull.number);
    try {
      findings = await deps.sonar.findings(deps.config.repo.sonarProjectKey, pull.number);
    } catch (error) {
      if (!(error instanceof UpstreamError)) throw error;
      deps.store.record(deps.run.runId, null, "discovery.findings_unavailable", { pr: pull.number, error: error.message });
    }
  }
  return { repoId, repo, pull: { ...pull, baseSha }, changedPaths, failingChecks, findings };
}

async function discoverOne(deps: Deps, repoId: string, pull: PullSummary): Promise<void> {
  const { store, run, config } = deps;
  const id = taskId(repoId, pull.number, pull.headSha);
  if (store.findTask(id)) return;
  if (pull.headRef.startsWith(config.repo.policy.branchPrefix)) return;
  const older = store.currentTaskFor(repoId, pull.number);
  if (older && older.headSha !== pull.headSha) {
    store.transition(older.taskId, "STALE", { detail: "The source PR has new commits" });
  }
  const observation = await observe(deps, repoId, pull);
  const admission = admitSource(observation, config.repo.policy);
  if (admission.decision === "ignore") return;
  store.createTask({ taskId: id, runId: run.runId, data: { observation, admission: admission.reasons } });
  store.transition(id, "SCOPING");
  if (admission.decision === "deny") {
    store.transition(id, "DENIED", { detail: admission.reasons });
    return;
  }
  store.transition(id, "QUEUED", { detail: admission.reasons });
}

export async function discover(deps: Deps): Promise<void> {
  const repo = await deps.github.getRepo(deps.config.repo.fullName);
  for (const pull of await deps.github.listOpenPulls(deps.config.repo.fullName)) {
    try {
      await discoverOne(deps, repo.id, pull);
    } catch (error) {
      if (!(error instanceof UpstreamError)) throw error;
      deps.store.record(deps.run.runId, null, "discovery.error", { pr: pull.number, error: error.message });
    }
  }
}

/** Finishes a task that was created but not yet scoped when the process stopped. */
function finishScoping(deps: Deps, task: Task): void {
  if (task.status === "DISCOVERED") deps.store.transition(task.taskId, "SCOPING");
  const admission = admitSource(task.data.observation, deps.config.repo.policy);
  deps.store.transition(task.taskId, admission.decision === "admit" ? "QUEUED" : "DENIED", { detail: admission.reasons });
}

async function readInputs(deps: Deps, task: Task): Promise<ReadinessInput> {
  const { github, sonar, config, store } = deps;
  const repo = config.repo.fullName;
  const { observation, patch } = task.data;
  const candidate = task.data.candidate!;
  const source = await github.getPull(repo, task.prNumber);
  const baseSha = await github.getBranchSha(repo, observation.pull.baseRef);
  const pull = await github.getPull(repo, candidate.prNumber!);
  const checks = await github.listCheckRuns(repo, candidate.commitSha);
  const verdict = await sonar.verdict(config.repo.sonarProjectKey, candidate.prNumber!, candidate.commitSha);
  const effects = store.effects(task.taskId);
  return {
    mode: deps.run.mode,
    source: { headSha: task.headSha, baseSha: observation.pull.baseSha },
    current: { headSha: source.state === "open" ? source.headSha : null, baseSha },
    worker: task.data.worker ?? null,
    patchAdmitted: patch?.admitted ?? false,
    candidate: {
      treeSha: candidate.treeSha,
      commitSha: candidate.commitSha,
      expectedBaseRef: observation.pull.baseRef,
      pull: {
        open: pull.state === "open",
        headSha: pull.headSha,
        baseRef: pull.baseRef,
        markerPresent: pull.body.includes(pullMarker(task.taskId))
      }
    },
    localChecks: task.data.localChecks ?? [],
    requiredLocalChecks: config.repo.policy.localCommands.map((command) => command.name),
    requiredChecks: config.repo.policy.requiredChecks,
    checks,
    sonar: verdict,
    unresolvedEffect: effects.some((effect) => effect.doneAt === null)
  };
}

function gateExpired(deps: Deps, task: Task): boolean {
  const published = deps.store.effects(task.taskId).find((effect) => effect.key.startsWith("pull:") && effect.receipt);
  const since = published?.doneAt ?? task.updatedAt;
  return deps.now().getTime() - Date.parse(since) > deps.config.gateTimeoutMinutes * 60_000;
}

const codes = (readiness: Readiness | undefined) => readiness?.reasons.map((reason) => reason.code).join(",") ?? "";

async function watch(deps: Deps, task: Task): Promise<void> {
  const inputs = await readInputs(deps, task);
  const readiness = evaluateReadiness(inputs);
  const previous = task.data.readiness;
  const changed = previous?.status !== readiness.status || codes(previous) !== codes(readiness);
  deps.store.update(task.taskId, { readiness: { ...readiness, at: deps.now().toISOString() } });
  if (changed) {
    const required = new Set(deps.config.repo.policy.requiredChecks.map((check) => `${check.appSlug}/${check.name}`));
    deps.store.record(task.runId, task.taskId, "readiness", {
      ...readiness,
      commitSha: inputs.candidate?.commitSha,
      sonar: inputs.sonar,
      checks: inputs.checks
        .filter((check) => required.has(`${check.appSlug}/${check.name}`))
        .map((check) => ({ name: check.name, appSlug: check.appSlug, conclusion: check.conclusion, url: check.url }))
    });
  }

  if (task.status === "READY_FOR_REVIEW") {
    if (readiness.status === "stale" || readiness.status === "blocked") {
      deps.store.transition(task.taskId, "STALE", { detail: readiness.reasons });
    }
    return;
  }
  if (readiness.status === "ready") {
    deps.store.transition(task.taskId, "READY_FOR_REVIEW", { detail: "all required evidence passed" });
  } else if (readiness.status === "stale") {
    deps.store.transition(task.taskId, "STALE", { detail: readiness.reasons });
  } else if (readiness.status === "blocked") {
    const failed = readiness.reasons.filter((r) => r.code === "check_failed" || r.code === "quality_gate_failed");
    if (failed.length === 0) {
      deps.store.transition(task.taskId, "NEEDS_HUMAN", { detail: readiness.reasons });
      return;
    }
    const why = `The candidate failed: ${failed.map((r) => `${r.code} ${r.detail}`).join("; ")}`;
    const findings = await deps.sonar.findings(deps.config.repo.sonarProjectKey, task.data.candidate!.prNumber!);
    const observation = { ...task.data.observation, findings };
    retryOrExhaust(deps, deps.store.update(task.taskId, { observation }), why);
  } else if (!readiness.factsPassed && gateExpired(deps, task)) {
    const why = `No verdict after ${deps.config.gateTimeoutMinutes} minutes: ${codes(readiness)}`;
    deps.store.transition(task.taskId, "NEEDS_HUMAN", { data: { note: why }, detail: why });
  }
}

async function advance(deps: Deps, task: Task): Promise<void> {
  if (task.status === "DISCOVERED" || task.status === "SCOPING") {
    finishScoping(deps, task);
    return;
  }
  if (ATTEMPT_STATES.has(task.status)) {
    const result = await runAttempt(deps, task.taskId);
    if (!result.ok && result.error) {
      const failure = result.error;
      if (!failure.retryable) {
        deps.store.transition(task.taskId, "FAILED", { data: { note: failure.message }, detail: failure.message });
      } else throw new UpstreamError("unavailable", failure.message);
    }
    return;
  }
  if ((task.status === "WAITING_GATE" || task.status === "READY_FOR_REVIEW") && task.data.candidate?.prNumber) {
    await watch(deps, task);
  }
}

function noteError(deps: Deps, task: Task, error: unknown): void {
  const current = deps.store.getTask(task.taskId);
  if (TERMINAL.has(current.status)) return;
  const streak = (current.data.errorStreak ?? 0) + 1;
  deps.store.update(task.taskId, { errorStreak: streak });
  deps.store.record(task.runId, task.taskId, "task.error", { error: message(error), streak });
  const retryable = error instanceof UpstreamError && error.retryable;
  if ((!retryable || streak >= MAX_ERROR_STREAK) && current.status !== "READY_FOR_REVIEW") {
    deps.store.transition(task.taskId, "NEEDS_HUMAN", { data: { note: message(error) }, detail: message(error) });
  }
}

export async function tick(deps: Deps): Promise<void> {
  try {
    await discover(deps);
  } catch (error) {
    if (!(error instanceof UpstreamError)) throw error;
    deps.store.record(deps.run.runId, null, "discovery.error", { category: error.category, error: error.message });
  }
  // One at a time: a single repair worker.
  for (const { taskId: id } of deps.store.listTasks(deps.run.runId)) {
    const task = deps.store.getTask(id);
    if (TERMINAL.has(task.status)) continue;
    try {
      await advance(deps, task);
      if (deps.store.getTask(id).data.errorStreak) deps.store.update(id, { errorStreak: 0 });
    } catch (error) {
      noteError(deps, task, error);
    }
  }
  const tasks = deps.store.listTasks(deps.run.runId);
  const open = tasks.filter((task) => !TERMINAL.has(task.status) && task.status !== "READY_FOR_REVIEW").length;
  deps.store.record(deps.run.runId, null, "heartbeat", { tasks: tasks.length, open });
}
