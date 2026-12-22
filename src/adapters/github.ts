/** GitHub REST. There is deliberately no merge, update or delete call here. */
import { z } from "zod";
import type { CheckRun, PullSummary, RepoInfo } from "../domain/types.ts";
import { JsonHttp, type Fetch } from "./http.ts";
import { UpstreamError, type GitHubPort } from "./ports.ts";

/** owner/name, where neither part is "." or "..": those would change the request path. */
export const REPO_NAME = /^(?!\.{1,2}\/)[A-Za-z0-9_.-]+\/(?!\.{1,2}$)[A-Za-z0-9_.-]+$/;
const PAGE = 100;
const MAX_PAGES = 5;

const repoSchema = z.object({
  id: z.number(),
  full_name: z.string(),
  private: z.boolean(),
  default_branch: z.string(),
  permissions: z.object({ push: z.boolean() }).optional()
});

const pullSchema = z.object({
  number: z.number(),
  title: z.string(),
  body: z.string().nullable(),
  html_url: z.string(),
  state: z.enum(["open", "closed"]),
  draft: z.boolean().optional(),
  head: z.object({ ref: z.string(), sha: z.string(), repo: z.object({ id: z.number() }).nullable() }),
  base: z.object({ ref: z.string(), sha: z.string() })
});

const checksSchema = z.object({
  total_count: z.number(),
  check_runs: z.array(
    z.object({
      name: z.string(),
      head_sha: z.string(),
      status: z.string(),
      conclusion: z.string().nullable(),
      html_url: z.string().nullable(),
      app: z.object({ slug: z.string() }).nullable(),
      output: z.object({ title: z.string().nullable(), summary: z.string().nullable() }).optional()
    })
  )
});

const filesSchema = z.array(z.object({ filename: z.string(), previous_filename: z.string().optional() }));
const refSchema = z.object({ object: z.object({ sha: z.string() }) });

function toPull(pull: z.infer<typeof pullSchema>): PullSummary {
  return {
    number: pull.number,
    title: pull.title,
    body: pull.body ?? "",
    url: pull.html_url,
    state: pull.state,
    draft: pull.draft ?? false,
    headRef: pull.head.ref,
    headSha: pull.head.sha,
    // A deleted fork has no repository; it must never compare equal to the base repository.
    headRepoId: pull.head.repo ? String(pull.head.repo.id) : "deleted",
    baseRef: pull.base.ref,
    baseSha: pull.base.sha
  };
}

export class GitHubRest implements GitHubPort {
  readonly #http: JsonHttp;

  constructor(token: string, options: { base?: string; fetch?: Fetch; retryDelayMs?: number } = {}) {
    this.#http = new JsonHttp({
      base: options.base ?? "https://api.github.com",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "nightwatch"
      },
      fetch: options.fetch,
      retryDelayMs: options.retryDelayMs
    });
  }

  #path(repo: string, rest = ""): string {
    if (!REPO_NAME.test(repo)) throw new UpstreamError("rejected", "Not an owner/name repository");
    return `/repos/${repo}${rest}`;
  }

  /** Every page, or a failure. A silently shortened list could hide a protected file. */
  async #all<T>(path: string, schema: z.ZodType<T[]>): Promise<T[]> {
    const joiner = path.includes("?") ? "&" : "?";
    const items: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await this.#http.get(`${path}${joiner}per_page=${PAGE}&page=${page}`, schema);
      items.push(...batch);
      if (batch.length < PAGE) return items;
    }
    throw new UpstreamError("rejected", `More than ${MAX_PAGES * PAGE} items at ${path}`);
  }

  async getRepo(repo: string): Promise<RepoInfo> {
    const data = await this.#http.get(this.#path(repo), repoSchema);
    return {
      id: String(data.id),
      fullName: data.full_name,
      private: data.private,
      defaultBranch: data.default_branch,
      canPush: data.permissions?.push ?? false
    };
  }

  async listOpenPulls(repo: string): Promise<PullSummary[]> {
    const pulls = await this.#all(this.#path(repo, "/pulls?state=open"), z.array(pullSchema));
    return pulls.map(toPull);
  }

  async getPull(repo: string, number: number): Promise<PullSummary> {
    return toPull(await this.#http.get(this.#path(repo, `/pulls/${number}`), pullSchema));
  }

  async getBranchSha(repo: string, branch: string): Promise<string | null> {
    const path = this.#path(repo, `/git/ref/heads/${branch.split("/").map(encodeURIComponent).join("/")}`);
    try {
      return (await this.#http.get(path, refSchema)).object.sha;
    } catch (error) {
      if (error instanceof UpstreamError && error.category === "not_found") return null;
      throw error;
    }
  }

  async listChangedPaths(repo: string, number: number): Promise<string[]> {
    const files = await this.#all(this.#path(repo, `/pulls/${number}/files`), filesSchema);
    return files.flatMap((file) => (file.previous_filename ? [file.previous_filename, file.filename] : [file.filename]));
  }

  async listCheckRuns(repo: string, sha: string): Promise<CheckRun[]> {
    const path = this.#path(repo, `/commits/${encodeURIComponent(sha)}/check-runs?filter=latest&per_page=${PAGE}`);
    const data = await this.#http.get(path, checksSchema);
    if (data.total_count > data.check_runs.length) throw new UpstreamError("rejected", "Too many check runs to read");
    return data.check_runs.map((run) => ({
      name: run.name,
      sha: run.head_sha,
      status: run.status === "completed" ? "completed" : run.status === "in_progress" ? "in_progress" : "queued",
      conclusion: run.conclusion,
      appSlug: run.app?.slug ?? "",
      url: run.html_url ?? "",
      summary: [run.output?.title, run.output?.summary].filter(Boolean).join("\n").slice(0, 2000)
    }));
  }

  async findPullByBranch(repo: string, branch: string): Promise<PullSummary | null> {
    const owner = repo.split("/")[0] ?? "";
    const head = encodeURIComponent(`${owner}:${branch}`);
    const pulls = await this.#all(this.#path(repo, `/pulls?state=all&head=${head}`), z.array(pullSchema));
    const match = pulls.find((pull) => pull.head.ref === branch);
    return match ? toPull(match) : null;
  }

  async createPull(repo: string, input: { head: string; base: string; title: string; body: string }): Promise<PullSummary> {
    return toPull(await this.#http.post(this.#path(repo, "/pulls"), input, pullSchema));
  }
}
