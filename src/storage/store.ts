/**
 * The business ledger. SQLite is authoritative for what happened; Omega checkpoints only say
 * where a workflow can restart. Every state change and its event commit together.
 */
import { DatabaseSync } from "node:sqlite";
import { redactedJson } from "../domain/redact.ts";
import { alreadyPast, canTransition } from "../domain/transitions.ts";
import type { LocalCheck, Mode, Observation, Reason, TaskStatus, WorkerReceipt } from "../domain/types.ts";
import type { Readiness } from "../domain/readiness.ts";

export interface Candidate {
  attempt: number;
  branch: string;
  treeSha: string;
  commitSha: string;
  prNumber: number | null;
  prUrl: string | null;
}

export interface TaskData {
  observation: Observation;
  admission: Reason[];
  worker?: WorkerReceipt | null;
  patch?: { admitted: boolean; reasons: Reason[]; files: string[]; treeSha: string; text: string; truncated: boolean };
  /** The same checks run on the source head, before any repair. */
  baseline?: LocalCheck[];
  localChecks?: LocalCheck[];
  candidate?: Candidate | null;
  readiness?: Readiness & { at: string };
  note?: string;
  errorStreak?: number;
}

export interface Task {
  taskId: string;
  runId: string;
  repoId: string;
  repo: string;
  prNumber: number;
  headSha: string;
  status: TaskStatus;
  attempt: number;
  data: TaskData;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEvent {
  seq: number;
  runId: string;
  taskId: string | null;
  type: string;
  at: string;
  payload: unknown;
}

export interface Effect {
  key: string;
  taskId: string;
  kind: string;
  request: unknown;
  receipt: unknown;
  intentAt: string;
  doneAt: string | null;
}

export interface Run {
  runId: string;
  mode: Mode;
  startedAt: string;
}

export class TransitionError extends Error {}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS runs(run_id TEXT PRIMARY KEY, mode TEXT NOT NULL, started_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tasks(
  task_id TEXT PRIMARY KEY, run_id TEXT NOT NULL, repo_id TEXT NOT NULL, repo TEXT NOT NULL,
  pr_number INTEGER NOT NULL, head_sha TEXT NOT NULL, status TEXT NOT NULL, attempt INTEGER NOT NULL,
  data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_task_per_pr ON tasks(repo_id, pr_number)
  WHERE status NOT IN ('DENIED','NEEDS_HUMAN','FAILED','STALE','CANCELLED','EXHAUSTED','READY_FOR_REVIEW');
CREATE TABLE IF NOT EXISTS events(
  seq INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, task_id TEXT, type TEXT NOT NULL,
  at TEXT NOT NULL, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS effects(
  key TEXT PRIMARY KEY, task_id TEXT NOT NULL, kind TEXT NOT NULL, request TEXT NOT NULL,
  receipt TEXT, intent_at TEXT NOT NULL, done_at TEXT);
CREATE TABLE IF NOT EXISTS lease(name TEXT PRIMARY KEY, owner TEXT NOT NULL, expires_at INTEGER NOT NULL);
`;

type Row = Record<string, unknown>;

function toTask(row: Row): Task {
  return {
    taskId: String(row.task_id),
    runId: String(row.run_id),
    repoId: String(row.repo_id),
    repo: String(row.repo),
    prNumber: Number(row.pr_number),
    headSha: String(row.head_sha),
    status: String(row.status) as TaskStatus,
    attempt: Number(row.attempt),
    data: JSON.parse(String(row.data)) as TaskData,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function toEffect(row: Row): Effect {
  return {
    key: String(row.key),
    taskId: String(row.task_id),
    kind: String(row.kind),
    request: JSON.parse(String(row.request)),
    receipt: row.receipt === null ? null : JSON.parse(String(row.receipt)),
    intentAt: String(row.intent_at),
    doneAt: row.done_at === null ? null : String(row.done_at)
  };
}

export class Store {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#db = new DatabaseSync(path);
    this.#db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;");
    this.#db.exec(SCHEMA);
    this.#now = now;
  }

  close(): void {
    this.#db.close();
  }

  #stamp(): string {
    return this.#now().toISOString();
  }

  #atomically<T>(work: () => T): T {
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.#db.exec("COMMIT");
      return result;
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }

  createRun(runId: string, mode: Mode): Run {
    const run = { runId, mode, startedAt: this.#stamp() };
    this.#atomically(() => {
      this.#db.prepare("INSERT INTO runs VALUES (?,?,?)").run(run.runId, run.mode, run.startedAt);
      this.#insertEvent(runId, null, "run.started", { mode });
    });
    return run;
  }

  latestRun(): Run | null {
    const row = this.#db.prepare("SELECT * FROM runs ORDER BY started_at DESC LIMIT 1").get() as Row | undefined;
    if (!row) return null;
    return { runId: String(row.run_id), mode: String(row.mode) as Mode, startedAt: String(row.started_at) };
  }

  #insertEvent(runId: string, taskId: string | null, type: string, payload: unknown): void {
    this.#db
      .prepare("INSERT INTO events(run_id, task_id, type, at, payload) VALUES (?,?,?,?,?)")
      .run(runId, taskId, type, this.#stamp(), redactedJson(payload ?? {}));
  }

  record(runId: string, taskId: string | null, type: string, payload: unknown = {}): void {
    this.#insertEvent(runId, taskId, type, payload);
  }

  events(runId: string, afterSeq = 0): LedgerEvent[] {
    const rows = this.#db.prepare("SELECT * FROM events WHERE run_id = ? AND seq > ? ORDER BY seq").all(runId, afterSeq) as Row[];
    return rows.map((row) => ({
      seq: Number(row.seq),
      runId: String(row.run_id),
      taskId: row.task_id === null ? null : String(row.task_id),
      type: String(row.type),
      at: String(row.at),
      payload: JSON.parse(String(row.payload))
    }));
  }

  findTask(taskId: string): Task | null {
    const row = this.#db.prepare("SELECT * FROM tasks WHERE task_id = ?").get(taskId) as Row | undefined;
    return row ? toTask(row) : null;
  }

  getTask(taskId: string): Task {
    const task = this.findTask(taskId);
    if (!task) throw new Error(`Unknown task ${taskId}`);
    return task;
  }

  listTasks(runId: string): Task[] {
    const rows = this.#db.prepare("SELECT * FROM tasks WHERE run_id = ? ORDER BY created_at, task_id").all(runId) as Row[];
    return rows.map(toTask);
  }

  /** The unfinished or ready task for a pull request, if any. */
  currentTaskFor(repoId: string, prNumber: number): Task | null {
    const row = this.#db
      .prepare(
        `SELECT * FROM tasks WHERE repo_id = ? AND pr_number = ?
         AND status NOT IN ('DENIED','NEEDS_HUMAN','FAILED','STALE','CANCELLED','EXHAUSTED')`
      )
      .get(repoId, prNumber) as Row | undefined;
    return row ? toTask(row) : null;
  }

  createTask(input: { taskId: string; runId: string; data: TaskData }): Task {
    const { observation } = input.data;
    return this.#atomically(() => {
      const at = this.#stamp();
      this.#db
        .prepare("INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?,?,?)")
        .run(
          input.taskId,
          input.runId,
          observation.repoId,
          observation.repo,
          observation.pull.number,
          observation.pull.headSha,
          "DISCOVERED",
          1,
          redactedJson(input.data),
          at,
          at
        );
      this.#insertEvent(input.runId, input.taskId, "task.discovered", {
        repo: observation.repo,
        pr: observation.pull.number,
        headSha: observation.pull.headSha
      });
      return this.getTask(input.taskId);
    });
  }

  #write(task: Task, status: TaskStatus, attempt: number, data: TaskData): void {
    this.#db
      .prepare("UPDATE tasks SET status = ?, attempt = ?, data = ?, updated_at = ? WHERE task_id = ?")
      .run(status, attempt, redactedJson(data), this.#stamp(), task.taskId);
  }

  update(taskId: string, patch: Partial<TaskData>): Task {
    return this.#atomically(() => {
      const task = this.getTask(taskId);
      this.#write(task, task.status, task.attempt, { ...task.data, ...patch });
      return this.getTask(taskId);
    });
  }

  /**
   * Moves a task, with its data and event, in one transaction. A step that is re-run after a
   * crash may ask for a state already reached; that keeps the status and records nothing.
   */
  transition(
    taskId: string,
    to: TaskStatus,
    change: { data?: Partial<TaskData>; attempt?: number; detail?: unknown } = {}
  ): Task {
    return this.#atomically(() => {
      const task = this.getTask(taskId);
      const data = { ...task.data, ...change.data };
      if (task.status === to || alreadyPast(task.status, to)) {
        this.#write(task, task.status, task.attempt, data);
        return this.getTask(taskId);
      }
      if (!canTransition(task.status, to)) throw new TransitionError(`${task.status} -> ${to} is not allowed`);
      const attempt = change.attempt ?? task.attempt;
      this.#write(task, to, attempt, data);
      this.#insertEvent(task.runId, taskId, "task.transition", { from: task.status, to, attempt, detail: change.detail });
      return this.getTask(taskId);
    });
  }

  effect(key: string): Effect | null {
    const row = this.#db.prepare("SELECT * FROM effects WHERE key = ?").get(key) as Row | undefined;
    return row ? toEffect(row) : null;
  }

  effects(taskId: string): Effect[] {
    const rows = this.#db.prepare("SELECT * FROM effects WHERE task_id = ? ORDER BY intent_at, key").all(taskId) as Row[];
    return rows.map(toEffect);
  }

  /** Persists intent before an external effect. `interrupted` means an earlier try left no receipt. */
  intend(task: Task, kind: string, key: string, request: unknown): { effect: Effect; interrupted: boolean } {
    return this.#atomically(() => {
      const existing = this.effect(key);
      if (existing) return { effect: existing, interrupted: existing.doneAt === null };
      this.#db
        .prepare("INSERT INTO effects VALUES (?,?,?,?,NULL,?,NULL)")
        .run(key, task.taskId, kind, redactedJson(request), this.#stamp());
      this.#insertEvent(task.runId, task.taskId, `effect.intent`, { kind, key });
      return { effect: this.effect(key)!, interrupted: false };
    });
  }

  confirm(task: Task, key: string, receipt: unknown, how: "performed" | "reconciled"): void {
    this.#atomically(() => {
      const { changes } = this.#db
        .prepare("UPDATE effects SET receipt = ?, done_at = ? WHERE key = ? AND done_at IS NULL")
        .run(redactedJson(receipt), this.#stamp(), key);
      // Confirming twice must not make the log claim the effect happened twice.
      if (changes === 0) return;
      this.#insertEvent(task.runId, task.taskId, `effect.${how}`, { key, receipt });
    });
  }

  /** One live worker per name. An expired lease, or one whose holder is gone, can be taken over. */
  acquireLease(name: string, owner: string, ttlMs: number, isGone: (holder: string) => boolean = () => false): boolean {
    return this.#atomically(() => {
      const now = this.#now().getTime();
      const row = this.#db.prepare("SELECT * FROM lease WHERE name = ?").get(name) as Row | undefined;
      if (row && String(row.owner) !== owner && Number(row.expires_at) > now && !isGone(String(row.owner))) return false;
      this.#db
        .prepare(
          `INSERT INTO lease VALUES (?,?,?) ON CONFLICT(name)
           DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at`
        )
        .run(name, owner, now + ttlMs);
      return true;
    });
  }

  /** True while some holder's lease has not expired. */
  leaseHeld(name: string): boolean {
    const row = this.#db.prepare("SELECT expires_at FROM lease WHERE name = ?").get(name) as Row | undefined;
    return row !== undefined && Number(row.expires_at) > this.#now().getTime();
  }

  releaseLease(name: string, owner: string): void {
    this.#db.prepare("DELETE FROM lease WHERE name = ? AND owner = ?").run(name, owner);
  }
}
