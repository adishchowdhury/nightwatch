/**
 * SAMPLE MODE ONLY. A stand-in GitHub, SonarQube and repair worker for tests and the crash
 * demo. Git, the tests of the sample project, SQLite and Omega are real. Nothing here is
 * evidence about GitHub, SonarQube or Tirion, and sample runs are never marked ready.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { GitHubPort, RepairRequest, SonarPort, WorkerPort } from "../adapters/ports.ts";
import { GitWorkspaces } from "../adapters/workspace.ts";
import type { CheckRun, Mode, PullSummary, RepoInfo, SonarVerdict, WorkerReceipt } from "../domain/types.ts";
import { parseConfig, type Config } from "../engine/config.ts";
import type { Boundary, Deps } from "../engine/deps.ts";
import { Store, type Run } from "../storage/store.ts";

export const SAMPLE_REPO = "sample/shop";
const REPO_ID = "42";
const RUN_ID = "sample-run";

const BASE_SOURCE = `export function total(prices) {
  return prices.reduce((sum, price) => sum + price, 0);
}
`;

const BROKEN_SOURCE = `export function total(prices, discount = 0) {
  const sum = prices.reduce((acc, price) => acc + price, 0);
  return sum - discount;
}
`;

export const FIXED_SOURCE = `export function total(prices, discount = 0) {
  const sum = prices.reduce((acc, price) => acc + price, 0);
  return sum * (1 - discount);
}
`;

const TEST_SOURCE = `import assert from "node:assert/strict";
import { test } from "node:test";
import { total } from "../src/money.js";

test("applies a fractional discount", () => {
  assert.equal(total([60, 40], 0.1), 90);
});
`;

interface State {
  pulls: PullSummary[];
}

function git(cwd: string, ...args: string[]): string {
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: cwd,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_AUTHOR_NAME: "Sample",
    GIT_AUTHOR_EMAIL: "sample@localhost",
    GIT_COMMITTER_NAME: "Sample",
    GIT_COMMITTER_EMAIL: "sample@localhost"
  };
  return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function readState(dir: string): State {
  return JSON.parse(readFileSync(join(dir, "github.json"), "utf8")) as State;
}

function writeState(dir: string, state: State): void {
  writeFileSync(join(dir, "github.json.tmp"), JSON.stringify(state, null, 2));
  renameSync(join(dir, "github.json.tmp"), join(dir, "github.json"));
}

/** Creates the sample remote with one open pull request whose test fails. */
export function createWorld(dir: string, extraFiles: Record<string, string> = {}): void {
  const origin = join(dir, "origin.git");
  const seed = join(dir, "seed");
  mkdirSync(origin, { recursive: true });
  mkdirSync(seed, { recursive: true });
  git(origin, "init", "--quiet", "--bare", "--initial-branch=main");
  git(origin, "config", "uploadpack.allowReachableSHA1InWant", "true");
  git(seed, "init", "--quiet", "--initial-branch=main");
  write(seed, "package.json", `${JSON.stringify({ name: "sample-shop", private: true, type: "module" })}\n`);
  write(seed, "src/money.js", BASE_SOURCE);
  git(seed, "add", "--all");
  git(seed, "commit", "--quiet", "-m", "total");
  git(seed, "push", "--quiet", origin, "main");
  const baseSha = git(seed, "rev-parse", "HEAD");
  git(seed, "checkout", "--quiet", "-b", "feature/discount");
  write(seed, "src/money.js", BROKEN_SOURCE);
  write(seed, "tests/money.test.js", TEST_SOURCE);
  for (const [path, content] of Object.entries(extraFiles)) write(seed, path, content);
  git(seed, "add", "--all");
  git(seed, "commit", "--quiet", "-m", "add discount");
  git(seed, "push", "--quiet", origin, "feature/discount");
  const headSha = git(seed, "rev-parse", "HEAD");
  writeState(dir, {
    pulls: [
      {
        number: 1,
        title: "Add a discount to the total",
        body: "",
        url: "sample://pull/1",
        state: "open",
        draft: false,
        headRef: "feature/discount",
        headSha,
        headRepoId: REPO_ID,
        baseRef: "main",
        baseSha
      }
    ]
  });
}

/** Opens another sample pull request, branched from main. */
export function addSamplePull(dir: string, branch: string, title: string, files: Record<string, string>): void {
  const seed = join(dir, "seed");
  git(seed, "checkout", "--quiet", "-B", branch, "main");
  for (const [path, content] of Object.entries(files)) write(seed, path, content);
  git(seed, "add", "--all");
  git(seed, "commit", "--quiet", "-m", title);
  git(seed, "push", "--quiet", join(dir, "origin.git"), branch);
  const state = readState(dir);
  const number = state.pulls.length + 1;
  state.pulls.push({
    ...state.pulls[0]!,
    number,
    title,
    url: `sample://pull/${number}`,
    headRef: branch,
    headSha: git(seed, "rev-parse", "HEAD")
  });
  writeState(dir, state);
  git(seed, "checkout", "--quiet", "feature/discount");
}

/** Adds a commit to the source branch, as its author would. */
export function pushToSourcePull(dir: string): void {
  const seed = join(dir, "seed");
  write(seed, "src/note.js", "export const note = 1;\n");
  git(seed, "add", "--all");
  git(seed, "commit", "--quiet", "-m", "more work");
  git(seed, "push", "--quiet", join(dir, "origin.git"), "feature/discount");
  const state = readState(dir);
  state.pulls[0]!.headSha = git(seed, "rev-parse", "HEAD");
  writeState(dir, state);
}

export function samplePulls(dir: string): PullSummary[] {
  return readState(dir).pulls;
}

export function sampleBranches(dir: string): string[] {
  return git(join(dir, "origin.git"), "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n");
}

export class SampleGitHub implements GitHubPort {
  readonly #dir: string;

  constructor(dir: string) {
    this.#dir = dir;
  }

  #tip(branch: string): string | null {
    try {
      return git(join(this.#dir, "origin.git"), "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`);
    } catch {
      return null; // rev-parse --quiet exits 1 only when the branch is missing
    }
  }

  async getRepo(): Promise<RepoInfo> {
    return { id: REPO_ID, fullName: SAMPLE_REPO, private: false, defaultBranch: "main", canPush: true };
  }

  async listOpenPulls(): Promise<PullSummary[]> {
    return readState(this.#dir).pulls.filter((pull) => pull.state === "open");
  }

  async getPull(_repo: string, number: number): Promise<PullSummary> {
    const pull = readState(this.#dir).pulls.find((entry) => entry.number === number);
    if (!pull) throw new Error(`No sample pull request #${number}`);
    return pull;
  }

  async getBranchSha(_repo: string, branch: string): Promise<string | null> {
    return this.#tip(branch);
  }

  async listChangedPaths(_repo: string, number: number): Promise<string[]> {
    const pull = await this.getPull(SAMPLE_REPO, number);
    return git(join(this.#dir, "origin.git"), "diff", "--name-only", `${pull.baseSha}...${pull.headSha}`).split("\n");
  }

  async listCheckRuns(_repo: string, sha: string): Promise<CheckRun[]> {
    const failed = readState(this.#dir).pulls.some((pull) => pull.headSha === sha && !pull.headRef.startsWith("nightwatch/"));
    return [
      {
        name: "test",
        sha,
        status: "completed",
        conclusion: failed ? "failure" : "success",
        appSlug: "sample-ci",
        url: "sample://check",
        summary: failed ? "Sample data: applies a fractional discount failed" : "Sample data: no CI ran"
      }
    ];
  }

  async findPullByBranch(_repo: string, branch: string): Promise<PullSummary | null> {
    return readState(this.#dir).pulls.find((pull) => pull.headRef === branch) ?? null;
  }

  async createPull(_repo: string, input: { head: string; base: string; title: string; body: string }): Promise<PullSummary> {
    const state = readState(this.#dir);
    const number = state.pulls.length + 1;
    const pull: PullSummary = {
      number,
      title: input.title,
      body: input.body,
      url: `sample://pull/${number}`,
      state: "open",
      draft: false,
      headRef: input.head,
      headSha: this.#tip(input.head) ?? "",
      headRepoId: REPO_ID,
      baseRef: input.base,
      baseSha: this.#tip(input.base) ?? ""
    };
    state.pulls.push(pull);
    writeState(this.#dir, state);
    return pull;
  }
}

export class SampleSonar implements SonarPort {
  async verdict(_projectKey: string, prNumber: number, sha: string): Promise<SonarVerdict> {
    return {
      status: "OK",
      prNumber,
      sha,
      conditions: [],
      reason: "Sample data: no analysis ran",
      observedAt: new Date().toISOString()
    };
  }

  async findings(): Promise<[]> {
    return [];
  }
}

/** Writes a fixed answer. It is not Tirion and it does not read the prompt. */
export class ScriptedWorker implements WorkerPort {
  readonly name = "sample-scripted (not Tirion)";
  readonly #edit: (workspace: string) => void;

  constructor(edit: (workspace: string) => void = (workspace) => write(workspace, "src/money.js", FIXED_SOURCE)) {
    this.#edit = edit;
  }

  async repair(request: RepairRequest): Promise<WorkerReceipt> {
    this.#edit(request.workspace);
    return { worker: this.name, outcome: "completed", sessionId: null, summary: "Sample scripted edit", durationMs: 0 };
  }
}

export function sampleConfig(dir: string): Config {
  return parseConfig({
    version: 1,
    stateDir: join(dir, "state"),
    pollSeconds: 1,
    repo: {
      fullName: SAMPLE_REPO,
      ownedFixture: true,
      sonarProjectKey: "sample_shop",
      policy: {
        version: "sample-1",
        allowedPaths: ["src/", "tests/"],
        requiredChecks: [{ name: "test", appSlug: "sample-ci" }],
        localCommands: [{ name: "test", argv: [process.execPath, "--test"], timeoutMs: 60_000 }]
      }
    }
  });
}

export interface SampleOptions {
  mode?: Mode;
  worker?: WorkerPort;
  github?: GitHubPort;
  onBoundary?: (boundary: Boundary) => void | Promise<void>;
}

/** Opens (or reopens) the sample run stored under `dir`. */
export function openSample(dir: string, options: SampleOptions = {}): Deps {
  const config = sampleConfig(dir);
  mkdirSync(config.stateDir, { recursive: true });
  const store = new Store(join(config.stateDir, "ledger.db"));
  const run: Run = store.latestRun() ?? store.createRun(RUN_ID, options.mode ?? "sample");
  return {
    store,
    run,
    config,
    github: options.github ?? new SampleGitHub(dir),
    sonar: new SampleSonar(),
    worker: options.worker ?? new ScriptedWorker(),
    workspaces: new GitWorkspaces(join(config.stateDir, "work"), { url: join(dir, "origin.git") }),
    stateDir: config.stateDir,
    now: () => new Date(),
    onBoundary: options.onBoundary
  };
}
