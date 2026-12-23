/** The morning report and event export, built only from what the ledger holds. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LedgerEvent, Run, Store, Task } from "../storage/store.ts";

export interface Measures {
  firstEventAt: string | null;
  lastEventAt: string | null;
  durationMinutes: number;
  heartbeats: number;
  largestGapMinutes: number;
  resumes: number;
}

export function measure(events: readonly LedgerEvent[]): Measures {
  const times = events.map((event) => Date.parse(event.at));
  let largestGap = 0;
  for (let i = 1; i < times.length; i++) largestGap = Math.max(largestGap, times[i]! - times[i - 1]!);
  const first = times[0];
  const last = times.at(-1);
  const minutes = (ms: number) => Math.round((ms / 60_000) * 10) / 10;
  return {
    firstEventAt: events[0]?.at ?? null,
    lastEventAt: events.at(-1)?.at ?? null,
    durationMinutes: first === undefined || last === undefined ? 0 : minutes(last - first),
    heartbeats: events.filter((event) => event.type === "heartbeat").length,
    largestGapMinutes: minutes(largestGap),
    resumes: events.filter((event) => event.type === "run.resumed").length
  };
}

const cell = (value: string) => value.replaceAll("|", "\\|").replaceAll("\n", " ").slice(0, 300);

function taskSection(store: Store, task: Task): string[] {
  const { observation, candidate, readiness, note } = task.data;
  const effects = store.effects(task.taskId);
  const lines = [
    `## PR #${task.prNumber}: ${cell(observation.pull.title)}`,
    "",
    `- Status: **${task.status}** after ${task.attempt} attempt(s)`,
    `- Source head: \`${task.headSha}\``,
    `- Failed checks: ${observation.failingChecks.map((check) => cell(check.name)).join(", ") || "none recorded"}`
  ];
  if (task.data.worker) lines.push(`- Worker: ${task.data.worker.worker}, ${task.data.worker.outcome}`);
  if (candidate) lines.push(`- Candidate: ${candidate.prUrl ?? "no pull request"} at \`${candidate.commitSha}\``);
  if (readiness) {
    lines.push(`- Readiness: **${readiness.status}**, last checked ${readiness.at}`);
    for (const reason of readiness.reasons) lines.push(`  - ${reason.code}: ${cell(reason.detail)}`);
  }
  if (note) lines.push(`- Note: ${cell(note)}`);
  const unconfirmed = effects.filter((effect) => effect.doneAt === null);
  lines.push(`- External effects: ${effects.length - unconfirmed.length} confirmed, ${unconfirmed.length} unconfirmed`);
  return [...lines, ""];
}

export function report(store: Store, run: Run): string {
  const tasks = store.listTasks(run.runId);
  const measures = measure(store.events(run.runId));
  const counts = new Map<string, number>();
  for (const task of tasks) counts.set(task.status, (counts.get(task.status) ?? 0) + 1);
  const ready = tasks.filter((task) => task.data.readiness?.status === "ready").length;
  const header = [
    `# NIGHTWATCH shift report: ${run.runId}`,
    "",
    run.mode === "live" ? "Mode: live" : `Mode: **${run.mode}**. This is not evidence of a real run.`,
    "",
    "| Measure | Value |",
    "|---|---|",
    `| First event | ${measures.firstEventAt ?? "none"} |`,
    `| Last event | ${measures.lastEventAt ?? "none"} |`,
    `| Span | ${measures.durationMinutes} minutes |`,
    `| Heartbeats | ${measures.heartbeats} |`,
    `| Largest gap between events | ${measures.largestGapMinutes} minutes |`,
    `| Resumed after a stop | ${measures.resumes} time(s) |`,
    `| Ready for review | ${ready} of ${tasks.length} task(s) |`,
    "",
    "| Status | Tasks |",
    "|---|---|",
    ...[...counts].map(([status, count]) => `| ${status} | ${count} |`),
    ""
  ];
  return [...header, ...tasks.flatMap((task) => taskSection(store, task))].join("\n");
}

export function writeEvidence(store: Store, run: Run, outDir: string): string {
  const dir = join(outDir, run.runId);
  mkdirSync(dir, { recursive: true });
  const events = store.events(run.runId);
  writeFileSync(join(dir, "events.jsonl"), events.map((event) => JSON.stringify(event)).join("\n") + "\n");
  writeFileSync(join(dir, "report.md"), report(store, run));
  return dir;
}
