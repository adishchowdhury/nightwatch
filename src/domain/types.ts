/** Serialized domain types. No framework imports here. */

export type Mode = "live" | "sample" | "replay";

export const TASK_STATUSES = [
  "DISCOVERED",
  "SCOPING",
  "QUEUED",
  "WORKSPACE_READY",
  "REPAIRING",
  "PATCH_RECORDED",
  "LOCAL_VERIFY",
  "PUBLISH_INTENT",
  "PUBLISHED",
  "WAITING_GATE",
  "READY_FOR_REVIEW",
  "RETRY_QUEUED",
  "DENIED",
  "NEEDS_HUMAN",
  "FAILED",
  "STALE",
  "CANCELLED",
  "EXHAUSTED"
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface RepoInfo {
  id: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  canPush: boolean;
}

export interface PullSummary {
  number: number;
  title: string;
  body: string;
  url: string;
  state: "open" | "closed";
  draft: boolean;
  headRef: string;
  headSha: string;
  headRepoId: string;
  baseRef: string;
  baseSha: string;
}

export interface CheckRun {
  name: string;
  sha: string;
  status: "queued" | "in_progress" | "completed";
  conclusion: string | null;
  appSlug: string;
  url: string;
  summary: string;
}

export interface Finding {
  id: string;
  rule: string;
  file: string;
  line: number | null;
  message: string;
}

export interface Observation {
  repoId: string;
  repo: string;
  pull: PullSummary;
  changedPaths: string[];
  failingChecks: CheckRun[];
  findings: Finding[];
}

export interface DiffFile {
  path: string;
  status: "added" | "modified" | "deleted" | "type_changed";
  additions: number;
  deletions: number;
  binary: boolean;
  oldMode: string;
  newMode: string;
  addedLines: string[];
}

export interface LocalCheck {
  name: string;
  status: "passed" | "failed" | "timeout" | "not_run";
  exitCode: number | null;
  durationMs: number;
  treeSha: string;
  outputTail: string;
}

export interface GateCondition {
  metric: string;
  status: string;
  comparator?: string;
  threshold?: string;
  actual?: string;
}

export interface SonarVerdict {
  status: "OK" | "ERROR" | "PENDING" | "UNKNOWN";
  prNumber: number;
  /** The commit the verdict was tied to, or null when it could not be tied to one. */
  sha: string | null;
  conditions: GateCondition[];
  reason: string;
  observedAt: string;
}

export interface WorkerReceipt {
  /** What ran. Anything that is not the Tirion CLI must say so here. */
  worker: string;
  outcome: "completed" | "failed" | "timed_out";
  sessionId: string | null;
  summary: string;
  durationMs: number;
}

export interface Reason {
  code: string;
  detail: string;
}

export interface RequiredCheck {
  name: string;
  appSlug: string;
}

export interface LocalCommand {
  name: string;
  argv: string[];
  timeoutMs: number;
}

export interface Policy {
  version: string;
  /** Directory prefixes, such as "src/", that a source PR and a repair may touch. */
  allowedPaths: string[];
  maxFiles: number;
  maxChangedLines: number;
  maxAttempts: number;
  branchPrefix: string;
  requiredChecks: RequiredCheck[];
  localCommands: LocalCommand[];
}
