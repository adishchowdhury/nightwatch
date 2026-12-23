import type { CheckRun, Finding, PullSummary, RepoInfo, SonarVerdict, WorkerReceipt } from "../domain/types.ts";

export type ErrorCategory = "rate_limited" | "timeout" | "unavailable" | "unauthorized" | "not_found" | "rejected" | "malformed";

export class UpstreamError extends Error {
  readonly category: ErrorCategory;
  readonly retryable: boolean;

  constructor(category: ErrorCategory, message: string) {
    super(message);
    this.name = "UpstreamError";
    this.category = category;
    this.retryable = category === "rate_limited" || category === "timeout" || category === "unavailable";
  }
}

export interface GitHubPort {
  getRepo(repo: string): Promise<RepoInfo>;
  listOpenPulls(repo: string): Promise<PullSummary[]>;
  getPull(repo: string, number: number): Promise<PullSummary>;
  /** Null when the branch does not exist. */
  getBranchSha(repo: string, branch: string): Promise<string | null>;
  listChangedPaths(repo: string, number: number): Promise<string[]>;
  listCheckRuns(repo: string, sha: string): Promise<CheckRun[]>;
  findPullByBranch(repo: string, branch: string): Promise<PullSummary | null>;
  createPull(repo: string, input: { head: string; base: string; title: string; body: string }): Promise<PullSummary>;
}

export interface SonarPort {
  /** A verdict that is tied to `sha`, or one whose status says why it is not. */
  verdict(projectKey: string, prNumber: number, sha: string): Promise<SonarVerdict>;
  findings(projectKey: string, prNumber: number): Promise<Finding[]>;
}

export interface RepairRequest {
  /** Plain files of the source head. It holds no Git metadata and no credentials. */
  workspace: string;
  prompt: string;
  label: string;
}

export interface WorkerPort {
  readonly name: string;
  repair(request: RepairRequest): Promise<WorkerReceipt>;
}
