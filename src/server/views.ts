/** What the console shows. Every value is read from the ledger; a missing one stays missing. */
import { createHash } from "node:crypto";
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
  /** True when the ledger holds a confirmed receipt for this step. */
  receipt: boolean;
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

export interface DiffFileView {
  path: string;
  allowed: boolean;
  added: number;
  removed: number;
}

export interface AttemptView {
  attempt: number;
  startedAt: string;
  lastStatus: TaskStatus;
  current: boolean;
}

/** One required piece of evidence, and whether the ledger actually holds it. */
export interface EvidenceSlot {
  key: string;
  label: string;
  present: boolean;
  detail: string;
}

export interface TaskView extends TaskCard {
  baseRef: string;
  baseSha: string;
  policyVersion: string;
  admission: Reason[];
  worker: WorkerReceipt | null;
  patch: { admitted: boolean; reasons: Reason[]; files: string[]; text: string; truncated: boolean } | null;
  diffFiles: DiffFileView[];
  localChecks: LocalCheck[];
  baseline: LocalCheck[];
  reasons: Reason[];
  sonar: SonarVerdict | null;
  checks: Array<{ name: string; appSlug: string; conclusion: string | null; url: string }>;
  effects: EffectView[];
  attempts: AttemptView[];
  evidence: EvidenceSlot[];
  /** A checksum over the recorded evidence. A fingerprint for comparing, not a guarantee. */
  capsuleHash: string;
  events: LedgerEvent[];
}

export type RunnerState = "active" | "stopped" | "offline" | "not_started";

export interface IntegrationRow {
  name: string;
  state: "observed" | "not_observed" | "error";
  detail: string;
  at: string | null;
}

export interface ShiftView {
  repo: string;
  run: { runId: string; mode: Mode; startedAt: string } | null;
  runner: { state: RunnerState; lastEventAt: string | null; pollSeconds: number };
  measures: Measures | null;
  counts: { discovered: number; eligible: number; ready: number; needsPerson: number; inProgress: number };
  tasks: TaskCard[];
  recent: LedgerEvent[];
  integrations: IntegrationRow[];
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

function rail(task: Task, receipts: ReadonlySet<string>): RailStep[] {
  const { data, status } = task;
  const step = (key: RailStep["key"], label: string, state: StepState, note = "", receipt = false): RailStep => ({
    key,
    label,
    state,
    note,
    receipt
  });
  const denied = status === "DENIED";
  const off: StepState = TERMINAL.has(status) ? "skipped" : "pending";

  const scope = denied
    ? step("scope", "Scope", "failed", data.admission[0]?.code ?? "denied")
    : step("scope", "Scope", status === "DISCOVERED" || status === "SCOPING" ? "active" : "done");

  // Name the worker that actually ran; only a real Tirion receipt is called Tirion.
  const repairLabel = data.worker?.worker === "tirion" ? "Tirion" : "Repair";
  const repair = data.worker
    ? step("repair", repairLabel, data.worker.outcome === "completed" ? "done" : "failed", data.worker.worker, receipts.has("repair"))
    : step("repair", repairLabel, status === "REPAIRING" ? "active" : off);

  const failedCheck = data.localChecks?.find((check) => check.status !== "passed");
  const local =
    data.patch && !data.patch.admitted
      ? step("local", "Local test", "failed", "patch refused")
      : failedCheck
        ? step("local", "Local test", "failed", `${failedCheck.name} ${failedCheck.status}`)
        : data.localChecks?.length
          ? step("local", "Local test", "done", `${data.localChecks.length} passed`)
          : step("local", "Local test", status === "LOCAL_VERIFY" ? "active" : off);

  const candidate = data.candidate?.prNumber
    ? step("candidate", "Candidate", "done", `#${data.candidate.prNumber}`, receipts.has("pull"))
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

export function card(task: Task, maxAttempts: number, receipts: ReadonlySet<string> = new Set()): TaskCard {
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
    rail: rail(task, receipts)
  };
}

/** What the ledger shows about each outside system. Observation, never a live probe. */
function integrations(events: readonly LedgerEvent[], tasks: readonly Task[]): IntegrationRow[] {
  const last = (match: (event: LedgerEvent) => boolean) => events.findLast(match) ?? null;
  const row = (name: string, found: LedgerEvent | null, detail: string, errorMatch?: (e: LedgerEvent) => boolean) => {
    const error = errorMatch ? last(errorMatch) : null;
    if (error && (!found || error.seq > found.seq)) {
      return { name, state: "error" as const, detail: String((error.payload as { error?: string }).error ?? "error"), at: error.at };
    }
    return found
      ? { name, state: "observed" as const, detail, at: found.at }
      : { name, state: "not_observed" as const, detail: "nothing recorded", at: null };
  };

  const discovered = last((event) => event.type === "task.discovered");
  const sonarRead = last((event) => event.type === "readiness");
  const workerDone = tasks.findLast((task) => task.data.worker)?.data.worker ?? null;
  const workerEvent = last((event) => event.type === "effect.performed" && JSON.stringify(event.payload).includes("repair"));
  const checkpoint = last((event) => event.type === "workflow.resumed" || event.type === "effect.intent");

  return [
    row("GitHub", discovered, "pull requests read", (e) => e.type === "discovery.error"),
    row("SonarQube", sonarRead, "verdict read", (e) => e.type === "discovery.findings_unavailable"),
    {
      name: "Repair worker",
      state: workerDone ? "observed" : "not_observed",
      detail: workerDone ? `${workerDone.worker}: ${workerDone.outcome}` : "no worker has run",
      at: workerEvent?.at ?? null
    },
    row("Omega", checkpoint, "workflow steps journalled")
  ];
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
  const cards = tasks.map((task) => {
    const receipts = new Set(
      store
        .effects(task.taskId)
        .filter((effect) => effect.doneAt !== null)
        .map((effect) => effect.kind)
    );
    return card(task, config.repo.policy.maxAttempts, receipts);
  });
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
    recent: events.filter((event) => event.type !== "heartbeat").slice(-8).reverse(),
    integrations: integrations(events, tasks)
  };
}

/** Counts added and removed lines per file from the stored unified diff. */
export function diffFiles(text: string, allowed: readonly string[]): DiffFileView[] {
  const files: DiffFileView[] = [];
  let current: DiffFileView | null = null;
  for (const line of text.split("\n")) {
    const header = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (header) {
      const path = header[2]!;
      current = { path, allowed: allowed.includes(path), added: 0, removed: 0 };
      files.push(current);
    } else if (current && line.startsWith("+") && !line.startsWith("+++")) current.added += 1;
    else if (current && line.startsWith("-") && !line.startsWith("---")) current.removed += 1;
  }
  return files;
}

function attempts(events: readonly LedgerEvent[], task: Task): AttemptView[] {
  const seen = new Map<number, AttemptView>();
  for (const event of events) {
    if (event.type !== "task.transition") continue;
    const payload = event.payload as { to?: string; attempt?: number };
    const ordinal = payload.attempt ?? 1;
    const existing = seen.get(ordinal);
    if (existing) existing.lastStatus = (payload.to ?? existing.lastStatus) as TaskStatus;
    else {
      seen.set(ordinal, {
        attempt: ordinal,
        startedAt: event.at,
        lastStatus: (payload.to ?? task.status) as TaskStatus,
        current: false
      });
    }
  }
  const list = [...seen.values()].sort((a, b) => a.attempt - b.attempt);
  const latest = list.at(-1);
  if (latest) latest.current = true;
  return list;
}

function evidenceSlots(task: Task, sonar: SonarVerdict | null, required: number): EvidenceSlot[] {
  const { worker, patch, localChecks, candidate, readiness } = task.data;
  const checksReported = (readiness?.reasons ?? []).every(
    (reason) => !["check_not_reported", "check_running", "no_required_checks_configured"].includes(reason.code)
  );
  const slot = (key: string, label: string, present: boolean, detail: string): EvidenceSlot => ({ key, label, present, detail });
  return [
    slot("worker", "Repair receipt", worker?.outcome === "completed", worker ? worker.outcome : "no worker has run"),
    slot("patch", "Patch admitted", patch?.admitted === true, patch ? (patch.admitted ? "within policy" : "refused") : "no diff"),
    slot(
      "local",
      "Local checks",
      (localChecks?.length ?? 0) > 0 && (localChecks ?? []).every((check) => check.status === "passed"),
      localChecks?.length ? `${localChecks.filter((c) => c.status === "passed").length} of ${localChecks.length} passed` : "not run"
    ),
    slot("candidate", "Candidate published", Boolean(candidate?.prNumber), candidate?.prNumber ? `#${candidate.prNumber}` : "none"),
    slot("checks", "Required checks", Boolean(candidate) && checksReported, `${required} required`),
    slot("sonar", "Quality gate", sonar?.status === "OK" && sonar.sha === candidate?.commitSha, sonar?.status ?? "not read")
  ];
}

export function taskView(store: Store, config: Config, taskId: string): TaskView | null {
  const task = store.findTask(taskId);
  if (!task) return null;
  const events = store.events(task.runId).filter((event) => event.taskId === taskId);
  const lastReadiness = events.findLast((event) => event.type === "readiness");
  const payload = lastReadiness?.payload as { sonar?: SonarVerdict; checks?: TaskView["checks"] } | undefined;
  const { observation, admission, worker, patch, localChecks, baseline, readiness, candidate } = task.data;
  const effects = store.effects(taskId);
  const receipts = new Set(effects.filter((effect) => effect.doneAt !== null).map((effect) => effect.kind));
  const sonar = payload?.sonar ?? null;
  const evidence = evidenceSlots(task, sonar, config.repo.policy.requiredChecks.length);
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        task: taskId,
        head: task.headSha,
        base: observation.pull.baseSha,
        commit: candidate?.commitSha ?? null,
        tree: patch?.treeSha ?? null,
        worker: worker?.outcome ?? null,
        checks: (localChecks ?? []).map((check) => [check.name, check.status, check.treeSha]),
        sonar: sonar ? [sonar.status, sonar.sha] : null,
        policy: config.repo.policy.version
      })
    )
    .digest("hex");
  return {
    ...card(task, config.repo.policy.maxAttempts, receipts),
    baseRef: observation.pull.baseRef,
    baseSha: observation.pull.baseSha,
    policyVersion: config.repo.policy.version,
    admission,
    worker: worker ?? null,
    patch: patch ?? null,
    diffFiles: patch ? diffFiles(patch.text, patch.files) : [],
    localChecks: localChecks ?? [],
    baseline: baseline ?? [],
    reasons: readiness?.reasons ?? [],
    sonar,
    checks: payload?.checks ?? [],
    effects: effects.map(({ key, kind, intentAt, doneAt }) => ({ key, kind, intentAt, doneAt })),
    attempts: attempts(events, task),
    evidence,
    capsuleHash: hash,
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
