/**
 * SonarQube Cloud. A gate status counts only when the pull request analysis names the expected
 * commit both before and after the status is read. Anything else is pending or unknown.
 */
import { z } from "zod";
import type { Finding, SonarVerdict } from "../domain/types.ts";
import { JsonHttp, type Fetch } from "./http.ts";
import { UpstreamError, type SonarPort } from "./ports.ts";

const pullsSchema = z.object({
  pullRequests: z.array(z.object({ key: z.string(), commit: z.object({ sha: z.string() }).partial().optional() }))
});

const statusSchema = z.object({
  projectStatus: z.object({
    status: z.string(),
    conditions: z
      .array(
        z.object({
          metricKey: z.string(),
          status: z.string(),
          comparator: z.string().optional(),
          errorThreshold: z.string().optional(),
          actualValue: z.string().optional()
        })
      )
      .default([])
  })
});

const issuesSchema = z.object({
  issues: z.array(
    z.object({ key: z.string(), rule: z.string(), component: z.string(), line: z.number().optional(), message: z.string() })
  )
});

export class SonarCloud implements SonarPort {
  readonly #http: JsonHttp;
  readonly #now: () => Date;

  constructor(token: string, options: { base?: string; fetch?: Fetch; now?: () => Date; retryDelayMs?: number } = {}) {
    this.#http = new JsonHttp({
      base: options.base ?? "https://sonarcloud.io",
      headers: { authorization: `Bearer ${token}`, "user-agent": "nightwatch" },
      fetch: options.fetch,
      retryDelayMs: options.retryDelayMs
    });
    this.#now = options.now ?? (() => new Date());
  }

  async #analysedSha(projectKey: string, prNumber: number): Promise<string | null> {
    const path = `/api/project_pull_requests/list?project=${encodeURIComponent(projectKey)}`;
    const data = await this.#http.get(path, pullsSchema);
    return data.pullRequests.find((pull) => pull.key === String(prNumber))?.commit?.sha ?? null;
  }

  async verdict(projectKey: string, prNumber: number, sha: string): Promise<SonarVerdict> {
    const result = (status: SonarVerdict["status"], reason: string, extra: Partial<SonarVerdict> = {}): SonarVerdict => ({
      status,
      reason,
      prNumber,
      sha: null,
      conditions: [],
      observedAt: this.#now().toISOString(),
      ...extra
    });
    try {
      const before = await this.#analysedSha(projectKey, prNumber);
      if (before !== sha) return result("PENDING", "No analysis of this commit yet");
      const path =
        `/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}` + `&pullRequest=${prNumber}`;
      const { projectStatus } = await this.#http.get(path, statusSchema);
      if ((await this.#analysedSha(projectKey, prNumber)) !== sha) {
        return result("PENDING", "The analysis changed while it was being read");
      }
      const conditions = projectStatus.conditions.map((condition) => ({
        metric: condition.metricKey,
        status: condition.status,
        comparator: condition.comparator,
        threshold: condition.errorThreshold,
        actual: condition.actualValue
      }));
      const failed = conditions.filter((condition) => condition.status === "ERROR").map((condition) => condition.metric);
      if (projectStatus.status === "OK") return result("OK", "Quality gate passed", { sha, conditions });
      if (projectStatus.status === "ERROR") {
        return result("ERROR", `Quality gate failed: ${failed.join(", ")}`, { sha, conditions });
      }
      return result("UNKNOWN", `Unrecognised gate status ${projectStatus.status.slice(0, 40)}`, { conditions });
    } catch (error) {
      if (error instanceof UpstreamError) return result("UNKNOWN", `${error.category}: ${error.message}`);
      throw error;
    }
  }

  /** Fails unless the token can read this project. */
  async ping(projectKey: string): Promise<void> {
    await this.#http.get(`/api/project_pull_requests/list?project=${encodeURIComponent(projectKey)}`, pullsSchema);
  }

  async findings(projectKey: string, prNumber: number): Promise<Finding[]> {
    const path =
      `/api/issues/search?componentKeys=${encodeURIComponent(projectKey)}` + `&pullRequest=${prNumber}&resolved=false&ps=50`;
    const data = await this.#http.get(path, issuesSchema);
    return data.issues.map((issue) => ({
      id: issue.key,
      rule: issue.rule,
      file: issue.component.slice(issue.component.indexOf(":") + 1),
      line: issue.line ?? null,
      message: issue.message.slice(0, 500)
    }));
  }
}
