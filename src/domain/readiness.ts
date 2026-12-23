/**
 * The only place that may say a candidate is ready. Pure, and it fails closed: anything
 * missing, unrecognised or tied to another commit is never "ready".
 */
import type { CheckRun, LocalCheck, Mode, Reason, RequiredCheck, SonarVerdict, WorkerReceipt } from "./types.ts";

export type Verdict = "ready" | "waiting" | "blocked" | "stale" | "unknown";

export interface ReadinessInput {
  mode: Mode;
  source: { headSha: string; baseSha: string };
  current: { headSha: string | null; baseSha: string | null };
  worker: WorkerReceipt | null;
  patchAdmitted: boolean;
  candidate: {
    treeSha: string;
    commitSha: string;
    pull: { open: boolean; headSha: string; baseRef: string; markerPresent: boolean } | null;
    expectedBaseRef: string;
  } | null;
  localChecks: readonly LocalCheck[];
  requiredLocalChecks: readonly string[];
  requiredChecks: readonly RequiredCheck[];
  checks: readonly CheckRun[];
  sonar: SonarVerdict | null;
  unresolvedEffect: boolean;
}

export interface Readiness {
  status: Verdict;
  reasons: Reason[];
  /** True when every fact holds. In sample or replay mode this still does not make it "ready". */
  factsPassed: boolean;
}

interface Problem extends Reason {
  status: Exclude<Verdict, "ready">;
}

/** Most serious first. */
const SEVERITY: ReadonlyArray<Problem["status"]> = ["stale", "blocked", "unknown", "waiting"];

function problem(status: Problem["status"], code: string, detail: string): Problem {
  return { status, code, detail };
}

function sourceProblems(input: ReadinessInput): Problem[] {
  const found: Problem[] = [];
  const { current, source } = input;
  if (current.headSha === null || current.baseSha === null) {
    found.push(problem("unknown", "source_unreadable", "The source PR could not be re-read"));
  } else {
    if (current.headSha !== source.headSha) found.push(problem("stale", "source_head_moved", "The source PR has new commits"));
    if (current.baseSha !== source.baseSha) found.push(problem("stale", "base_moved", "The base branch moved"));
  }
  return found;
}

function candidateProblems(input: ReadinessInput): Problem[] {
  const { candidate } = input;
  if (!candidate) return [problem("waiting", "no_candidate", "No candidate has been published")];
  const { pull } = candidate;
  if (!pull) return [problem("waiting", "no_candidate_pr", "No candidate pull request yet")];
  const found: Problem[] = [];
  if (!pull.open) found.push(problem("blocked", "candidate_closed", "The candidate pull request is closed"));
  if (pull.headSha !== candidate.commitSha) found.push(problem("stale", "candidate_head_moved", "The candidate branch changed"));
  if (pull.baseRef !== candidate.expectedBaseRef) found.push(problem("blocked", "candidate_base_wrong", pull.baseRef));
  if (!pull.markerPresent) found.push(problem("blocked", "marker_missing", "The task marker is missing"));
  return found;
}

function localProblems(input: ReadinessInput): Problem[] {
  const found: Problem[] = [];
  if (!input.worker || input.worker.outcome !== "completed") {
    found.push(problem("blocked", "worker_incomplete", "No completed repair invocation"));
  }
  if (!input.patchAdmitted) found.push(problem("blocked", "patch_not_admitted", "The diff did not pass policy"));
  if (input.requiredLocalChecks.length === 0) {
    found.push(problem("unknown", "no_local_checks_configured", "No local checks are configured"));
  }
  for (const name of input.requiredLocalChecks) {
    const check = input.localChecks.find((entry) => entry.name === name);
    if (!check || check.status === "not_run") found.push(problem("unknown", "local_check_missing", name));
    else if (check.treeSha !== input.candidate?.treeSha) found.push(problem("stale", "local_check_other_tree", name));
    else if (check.status !== "passed") found.push(problem("blocked", `local_check_${check.status}`, name));
  }
  return found;
}

function remoteCheckProblems(input: ReadinessInput): Problem[] {
  if (input.requiredChecks.length === 0) {
    return [problem("unknown", "no_required_checks_configured", "No required GitHub checks are configured")];
  }
  const found: Problem[] = [];
  const commit = input.candidate?.commitSha;
  for (const required of input.requiredChecks) {
    const matching = input.checks.filter(
      (check) => check.name === required.name && check.appSlug === required.appSlug && check.sha === commit
    );
    if (matching.length === 0) found.push(problem("waiting", "check_not_reported", required.name));
    else if (matching.some((check) => check.status !== "completed")) {
      found.push(problem("waiting", "check_running", required.name));
    } else if (matching.some((check) => check.conclusion !== "success")) {
      found.push(problem("blocked", "check_failed", required.name));
    }
  }
  return found;
}

function sonarProblems(input: ReadinessInput): Problem[] {
  const { sonar, candidate } = input;
  if (!sonar) return [problem("waiting", "sonar_not_read", "No SonarQube verdict yet")];
  if (sonar.status === "PENDING") return [problem("waiting", "sonar_pending", sonar.reason)];
  if (sonar.status === "UNKNOWN") return [problem("unknown", "sonar_unknown", sonar.reason)];
  if (sonar.sha === null || sonar.sha !== candidate?.commitSha) {
    return [problem("unknown", "sonar_other_commit", "The verdict is not tied to the candidate commit")];
  }
  if (sonar.status === "ERROR") return [problem("blocked", "quality_gate_failed", sonar.reason)];
  return [];
}

export function evaluateReadiness(input: ReadinessInput): Readiness {
  const problems = [
    ...sourceProblems(input),
    ...candidateProblems(input),
    ...localProblems(input),
    ...remoteCheckProblems(input),
    ...sonarProblems(input)
  ];
  if (input.unresolvedEffect) problems.push(problem("blocked", "unresolved_effect", "An external effect is unconfirmed"));
  const factsPassed = problems.length === 0;
  if (input.mode !== "live") {
    problems.push(problem("unknown", "not_live", `${input.mode} data is never marked ready`));
  }
  const status = SEVERITY.find((severity) => problems.some((entry) => entry.status === severity)) ?? "ready";
  return { status, factsPassed, reasons: problems.map(({ code, detail }) => ({ code, detail })) };
}
