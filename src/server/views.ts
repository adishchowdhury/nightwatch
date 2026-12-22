/** What the console shows. Every value is read from the ledger; a missing one stays missing. */
import type { Verdict } from "../domain/readiness.ts";
import { TERMINAL } from "../domain/transitions.ts";
import type { LocalCheck, Mode, Reason, SonarVerdict, TaskStatus, WorkerReceipt } from "../domain/types.ts";
import type { Config } from "../engine/config.ts";
import { measure, type Measures } from "../engine/report.ts";
import type { LedgerEvent, Store, Task } from "../storage/store.ts";

export type StepState = "done" | "active" | "waiting" | "failed" | "unknown" | "pending" | "skipped";

export interface RailStep {
  key: "detect" | "scope" | "repair" | "local" | "candidate" | "sonar" | "review";
  label: string;
  state: StepState;
  note: string;
}

export interface TaskCard {
  id: string;
  pr: number;
  title: string;
  sourceUrl: string;
  status: TaskStatus;
  attempt: number;
  maxAttempts: number;
  failedChecks: string[];
  headSha: string;
  commitSha: string | null;
  candidateUrl: string | null;
  verdict: Verdict | null;
  verifiedAt: string | null;
  note: string | null;
  updatedAt: string;
  rail: RailStep[];
}

export interface EffectView {
  key: string;
  kind: string;
  intentAt: string;
  doneAt: string | null;
}

export interface TaskView extends TaskCard {
  baseRef: string;
  baseSha: string;
  admission: Reason[];
  worker: WorkerReceipt | null;
  patch: { admitted: boolean; reasons: Reason[]; files: string[]; text: string; truncated: boolean } | null;
  localChecks: LocalCheck[];
  reasons: Reason[];
  sonar: SonarVerdict | null;
  effects: EffectView[];
  events: LedgerEvent[];
}

export type RunnerState = "active" | "stopped" | "offline" | "not_started";

export interface ShiftView {
  repo: string;
  run: { runId: string; mode: Mode; startedAt: string } | null;
  runner: { state: RunnerState; lastEventAt: string | null; pollSeconds: number };
  measures: Measures | null;
  counts: { discovered: number; eligible: number; ready: number; needsPerson: number; inProgress: number };
  tasks: TaskCard[];
  recent: LedgerEvent[];
}

export interface BriefView extends ShiftView {
  generatedAt: string;
  range: [number, number] | null;
  review: TaskCard[];
  notFixed: TaskCard[];
}

export interface PolicyView {
  repo: string;
  sonarProjectKey: string;
  pollSeconds: number;
  policy: Config["repo"]["policy"];
}

const has = (task: Task, ...codes: string[]) => task.data.readiness?.reasons.some((r) => codes.includes(r.code)) ?? false;

function rail(task: Task): RailStep[] {
  const { data, status } = task;
  const step = (key: RailStep["key"], label: string, state: StepState, note = ""): RailStep => ({ key, label, state, note });
  const denied = status === "DENIED";
  const off: StepState = TERMINAL.has(status) ? "skipped" : "pending";

  const scope = denied
    ? step("scope", "Scope", "failed", data.admission[0]?.code ?? "denied")
    : step("scope", "Scope", status === "DISCOVERED" || status === "SCOPING" ? "active" : "done");

  // Name the worker that actually ran; only a real Tirion receipt is called Tirion.
  const repairLabel = data.worker?.worker === "tirion" ? "Tirion" : "Repair";
  const repair = data.worker
    ? step("repair", repairLabel, data.worker.outcome === "completed" ? "done" : "failed", data.worker.worker)
    : step("repair", repairLabel, status === "REPAIRING" ? "active" : off);

  const failedCheck = data.localChecks?.find((check) => check.status !== "passed");
  const local =
    data.patch && !data.patch.admitted
      ? step("local", "Local test", "failed", "patch refused")
      : failedCheck
        ? step("local", "Local test", "failed", `${failedCheck.name} ${failedCheck.status}`)
        : data.localChecks?.length
          ? step("local", "Local test", "done")
          : step("local", "Local test", status === "LOCAL_VERIFY" ? "active" : off);

  const candidate = data.candidate?.prNumber
    ? step("candidate", "Candidate", "done", `#${data.candidate.prNumber}`)
    : step("candidate", "Candidate", status === "PUBLISH_INTENT" || status === "PUBLISHED" ? "active" : off);

  let sonar = step("sonar", "Sonar", off);
  if (data.candidate && data.readiness) {
    if (has(task, "quality_gate_failed")) sonar = step("sonar", "Sonar", "failed", "gate failed");
    else if (has(task, "sonar_pending", "sonar_not_read")) sonar = step("sonar", "Sonar", "waiting", "awaiting analysis");
    else if (has(task, "sonar_unknown", "sonar_other_commit")) sonar = step("sonar", "Sonar", "unknown", "not verified");
    else sonar = step("sonar", "Sonar", "done", has(task, "not_live") ? "sample" : "");
  } else if (status === "WAITING_GATE") sonar = step("sonar", "Sonar", "waiting", "not read yet");

  const review =
    status === "READY_FOR_REVIEW"
      ? step("review", "Review", "waiting", "needs a person")
      : status === "STALE"
        ? step("review", "Review", "failed", "stale")
        : step("review", "Review", off);

  return [step("detect", "Detect", "done"), scope, repair, local, candidate, sonar, review];
}

export function card(task: Task, maxAttempts: number): TaskCard {
  const { observation, candidate, readiness, note, admission } = task.data;
  return {
    id: task.taskId,
    pr: task.prNumber,
    title: observation.pull.title,
    sourceUrl: observation.pull.url,
    status: task.status,
    attempt: task.attempt,
    maxAttempts,
    failedChecks: observation.failingChecks.map((check) => check.name),
    headSha: task.headSha,
    commitSha: candidate?.commitSha ?? null,
    candidateUrl: candidate?.prUrl ?? null,
    verdict: readiness?.status ?? null,
    verifiedAt: readiness?.at ?? null,
    note: note ?? (task.status === "DENIED" ? admission.map((r) => `${r.code}: ${r.detail}`).join(", ") : null),
    updatedAt: task.updatedAt,
    rail: rail(task)
  };
}

export function shiftView(store: Store, config: Config): ShiftView {
  const run = store.latestRun();
  const events = run ? store.events(run.runId) : [];
  const tasks = run ? store.listTasks(run.runId) : [];
  const state: RunnerState = !run
    ? "not_started"
    : store.leaseHeld("runner")
      ? "active"
      : events.at(-1)?.type === "run.stopped"
        ? "stopped"
        : "offline";
  const cards = tasks.map((task) => card(task, config.repo.policy.maxAttempts));
  return {
    repo: config.repo.fullName,
    run,
    runner: { state, lastEventAt: events.at(-1)?.at ?? null, pollSeconds: config.pollSeconds },
    measures: run ? measure(events) : null,
    counts: {
      discovered: cards.length,
      eligible: cards.filter((t) => t.status !== "DENIED").length,
      ready: cards.filter((t) => t.status === "READY_FOR_REVIEW" && t.verdict === "ready").length,
      needsPerson: cards.filter((t) => ["NEEDS_HUMAN", "FAILED", "EXHAUSTED", "DENIED"].includes(t.status)).length,
      inProgress: tasks.filter((t) => !TERMINAL.has(t.status) && t.status !== "READY_FOR_REVIEW").length
    },
    tasks: cards.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    recent: events.filter((event) => event.type !== "heartbeat").slice(-8).reverse()
  };
}

export function taskView(store: Store, config: Config, taskId: string): TaskView | null {
  const task = store.findTask(taskId);
  if (!task) return null;
  const events = store.events(task.runId).filter((event) => event.taskId === taskId);
  const lastReadiness = events.findLast((event) => event.type === "readiness");
  const { observation, admission, worker, patch, localChecks, readiness } = task.data;
  return {
    ...card(task, config.repo.policy.maxAttempts),
    baseRef: observation.pull.baseRef,
    baseSha: observation.pull.baseSha,
    admission,
    worker: worker ?? null,
    patch: patch ?? null,
    localChecks: localChecks ?? [],
    reasons: readiness?.reasons ?? [],
    sonar: (lastReadiness?.payload as { sonar?: SonarVerdict } | undefined)?.sonar ?? null,
    effects: store.effects(taskId).map(({ key, kind, intentAt, doneAt }) => ({ key, kind, intentAt, doneAt })),
    events
  };
}

export function briefView(store: Store, config: Config, now: Date): BriefView {
  const shift = shiftView(store, config);
  const events = shift.run ? store.events(shift.run.runId) : [];
  const first = events[0];
  const last = events.at(-1);
  return {
    ...shift,
    generatedAt: now.toISOString(),
    range: first && last ? [first.seq, last.seq] : null,
    review: shift.tasks.filter((task) => task.candidateUrl && ["READY_FOR_REVIEW", "WAITING_GATE"].includes(task.status)),
    notFixed: shift.tasks.filter((task) =>
      ["DENIED", "NEEDS_HUMAN", "FAILED", "STALE", "CANCELLED", "EXHAUSTED"].includes(task.status)
    )
  };
}

export function policyView(config: Config): PolicyView {
  const { fullName, sonarProjectKey, policy } = config.repo;
  return { repo: fullName, sonarProjectKey, pollSeconds: config.pollSeconds, policy };
}
