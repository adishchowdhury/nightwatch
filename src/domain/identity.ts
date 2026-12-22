import { createHash } from "node:crypto";

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** One task per repository, pull request and source head. A new head is a new task. */
export function taskId(repoId: string, prNumber: number, headSha: string): string {
  return sha256(["task", "v1", repoId, String(prNumber), headSha].join("\u0000")).slice(0, 32);
}

export function attemptId(task: string, ordinal: number): string {
  return `${task}-a${ordinal}`;
}

export function candidateBranch(prefix: string, prNumber: number, task: string): string {
  return `${prefix}pr-${prNumber}-${task.slice(0, 8)}`;
}

export function pullMarker(task: string): string {
  return `<!-- nightwatch-task:${task} -->`;
}
