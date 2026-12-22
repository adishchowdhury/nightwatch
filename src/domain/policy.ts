/** Deterministic scope admission. No model output is consulted here. */
import type { DiffFile, Observation, Policy, Reason } from "./types.ts";

const PROTECTED_PATHS: ReadonlyArray<{ pattern: RegExp; code: string }> = [
  { pattern: /(^|\/)\./, code: "hidden_or_repo_config" },
  { pattern: /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|npm-shrinkwrap\.json)$/, code: "dependency_file" },
  { pattern: /(^|\/)(tsconfig[^/]*\.json|sonar-project\.properties|[^/]+\.config\.[cm]?[jt]s)$/, code: "tooling_config" },
  { pattern: /(^|\/)(auth|security|infra|deploy|secrets?)(\/|\.|$)/i, code: "security_sensitive" },
  { pattern: /(^|\/)(Dockerfile|CODEOWNERS)/, code: "infrastructure" }
];

export const TEST_FILE = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/;

const SUPPRESSIONS: readonly RegExp[] = [
  /\.(skip|only|todo)\s*\(/,
  /\b(xit|xdescribe|xtest)\s*\(/,
  /\b(skip|todo|only)\s*:\s*true\b/,
  /@ts-(ignore|nocheck|expect-error)/,
  /eslint-disable/,
  /\bNOSONAR\b/,
  /\b(c8|istanbul|node:coverage)\s+(ignore|disable)/
];

const PLAIN_FILE_MODE = "100644";

function isUnsafePath(path: string): boolean {
  if (path.length === 0 || path.startsWith("/") || path.startsWith("-")) return true;
  if (path.includes("\\") || path.includes("\u0000")) return true;
  return path.split("/").some((part) => part === ".." || part === ".");
}

/** Why a path may not be touched, or null when the policy allows it. */
export function pathViolation(path: string, policy: Policy): Reason | null {
  if (isUnsafePath(path)) return { code: "unsafe_path", detail: path };
  const protectedPath = PROTECTED_PATHS.find((rule) => rule.pattern.test(path));
  if (protectedPath) return { code: protectedPath.code, detail: path };
  if (!policy.allowedPaths.some((prefix) => path.startsWith(prefix))) return { code: "outside_allowed_paths", detail: path };
  return null;
}

export interface SourceAdmission {
  decision: "admit" | "deny" | "ignore";
  reasons: Reason[];
}

export function admitSource(observation: Observation, policy: Policy): SourceAdmission {
  const { pull } = observation;
  const ignore = (code: string, detail: string): SourceAdmission => ({ decision: "ignore", reasons: [{ code, detail }] });
  if (pull.state !== "open") return ignore("closed", `PR #${pull.number} is not open`);
  if (pull.headRef.startsWith(policy.branchPrefix)) return ignore("own_candidate", pull.headRef);
  if (pull.headRepoId !== observation.repoId) {
    return { decision: "deny", reasons: [{ code: "fork", detail: "The source branch is in another repository" }] };
  }
  if (observation.failingChecks.length === 0) return ignore("no_failing_checks", `PR #${pull.number} has no failed check`);

  const violations = observation.changedPaths
    .map((path) => pathViolation(path, policy))
    .filter((reason): reason is Reason => reason !== null);
  if (violations.length > 0) return { decision: "deny", reasons: violations };
  return {
    decision: "admit",
    reasons: [{ code: "in_scope", detail: observation.failingChecks.map((check) => check.name).join(", ") }]
  };
}

export interface PatchAdmission {
  admitted: boolean;
  reasons: Reason[];
}

function fileViolations(file: DiffFile, policy: Policy): Reason[] {
  const reasons: Reason[] = [];
  const add = (code: string) => reasons.push({ code, detail: file.path });
  const path = pathViolation(file.path, policy);
  if (path) reasons.push(path);
  if (file.binary) add("binary_file");
  if (file.status === "deleted") add(TEST_FILE.test(file.path) ? "test_deleted" : "file_deleted");
  if (file.status === "type_changed") add("type_changed");
  if (file.status === "modified" && TEST_FILE.test(file.path)) add("existing_test_modified");
  if (file.status !== "deleted" && file.newMode !== PLAIN_FILE_MODE) add("special_file_mode");
  if (file.status === "modified" && file.oldMode !== file.newMode) add("mode_changed");
  if (file.addedLines.some((line) => SUPPRESSIONS.some((pattern) => pattern.test(line)))) add("suppression_added");
  return reasons;
}

/** Applied to the diff measured by git, never to the worker's description of it. */
export function admitPatch(files: readonly DiffFile[], policy: Policy): PatchAdmission {
  const reasons: Reason[] = [];
  if (files.length === 0) reasons.push({ code: "empty_patch", detail: "The worker changed nothing" });
  if (files.length > policy.maxFiles) {
    reasons.push({ code: "too_many_files", detail: `${files.length} files, limit ${policy.maxFiles}` });
  }
  const lines = files.reduce((sum, file) => sum + file.additions + file.deletions, 0);
  if (lines > policy.maxChangedLines) {
    reasons.push({ code: "too_many_lines", detail: `${lines} changed lines, limit ${policy.maxChangedLines}` });
  }
  for (const file of files) reasons.push(...fileViolations(file, policy));
  return { admitted: reasons.length === 0, reasons };
}
