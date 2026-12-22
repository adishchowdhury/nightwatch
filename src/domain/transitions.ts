import type { TaskStatus } from "./types.ts";

/** The forward path of one attempt, in order. */
const PATH: readonly TaskStatus[] = [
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
  "READY_FOR_REVIEW"
];

export const TERMINAL: ReadonlySet<TaskStatus> = new Set<TaskStatus>([
  "DENIED",
  "NEEDS_HUMAN",
  "FAILED",
  "STALE",
  "CANCELLED",
  "EXHAUSTED"
]);

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  if (TERMINAL.has(from)) return false;
  if (from === "READY_FOR_REVIEW") return to === "STALE";
  if (to === "NEEDS_HUMAN" || to === "FAILED" || to === "STALE" || to === "CANCELLED") return true;
  if (to === "DENIED") return from === "DISCOVERED" || from === "SCOPING";
  if (to === "RETRY_QUEUED" || to === "EXHAUSTED") return from === "LOCAL_VERIFY" || from === "WAITING_GATE";
  if (from === "RETRY_QUEUED") return to === "WORKSPACE_READY";
  const index = PATH.indexOf(from);
  return index >= 0 && PATH[index + 1] === to;
}

/** True when a re-run step asks for a state the task has already passed in this attempt. */
export function alreadyPast(current: TaskStatus, target: TaskStatus): boolean {
  const now = PATH.indexOf(current);
  const wanted = PATH.indexOf(target);
  return now >= 0 && wanted >= 0 && now >= wanted;
}
