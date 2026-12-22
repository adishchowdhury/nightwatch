/**
 * Git work for one attempt. The repair worker sees only a directory of plain files. The Git
 * metadata lives beside it, so nothing the worker writes can change how Git runs.
 */
import { mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { redact, tail } from "../domain/redact.ts";
import type { DiffFile, LocalCheck, LocalCommand } from "../domain/types.ts";
import { baseEnv, exec } from "./exec.ts";
import { UpstreamError } from "./ports.ts";

const SHA = /^[0-9a-f]{40}$/;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const GIT_TIMEOUT_MS = 120_000;
/** How much of a repair diff is kept for review in the console. */
const MAX_DIFF_CHARS = 60_000;

export interface RemoteAccess {
  url: string;
  /** Sent to an HTTPS remote through the environment, never written to disk or argv. */
  token?: string;
}

export interface Workspace {
  root: string;
  files: string;
  gitDir: string;
  headSha: string;
}

function requireSha(sha: string): string {
  if (!SHA.test(sha)) throw new UpstreamError("malformed", `Not a commit id: ${sha.slice(0, 60)}`);
  return sha;
}

export class GitWorkspaces {
  readonly #root: string;
  readonly #remote: RemoteAccess;

  constructor(root: string, remote: RemoteAccess) {
    this.#root = resolve(root);
    this.#remote = remote;
  }

  #env(extra: Record<string, string> = {}): Record<string, string> {
    const env: Record<string, string> = {
      ...baseEnv(this.#root),
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_TERMINAL_PROMPT: "0",
      ...extra
    };
    for (const name of ["HTTPS_PROXY", "GIT_SSL_CAINFO"]) {
      const value = process.env[name];
      if (value) env[name] = value;
    }
    if (this.#remote.token && this.#remote.url.startsWith("https://")) {
      const basic = Buffer.from(`x-access-token:${this.#remote.token}`).toString("base64");
      env.GIT_CONFIG_COUNT = "1";
      env.GIT_CONFIG_KEY_0 = `http.${new URL(this.#remote.url).origin}/.extraheader`;
      env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${basic}`;
    }
    return env;
  }

  async #git(ws: Workspace, args: string[], env: Record<string, string> = {}): Promise<string> {
    const result = await exec(["git", `--git-dir=${ws.gitDir}`, `--work-tree=${ws.files}`, "-c", "core.hooksPath=/dev/null", ...args], {
      cwd: ws.files,
      env: this.#env(env),
      timeoutMs: GIT_TIMEOUT_MS,
      maxOutput: 8_000_000
    });
    if (result.timedOut) throw new UpstreamError("timeout", `git ${args[0]} timed out`);
    if (result.code !== 0) {
      const token = this.#remote.token ? [this.#remote.token] : [];
      throw new UpstreamError("rejected", `git ${args[0]} failed: ${tail(result.stderr.trim(), 600, token)}`);
    }
    return result.stdout;
  }

  paths(attempt: string, headSha: string): Workspace {
    if (!/^[A-Za-z0-9-]+$/.test(attempt)) throw new Error(`Unsafe attempt id ${attempt}`);
    const root = join(this.#root, attempt);
    return { root, files: join(root, "files"), gitDir: join(root, "trusted.git"), headSha: requireSha(headSha) };
  }

  /** Discards whatever was there and materialises the source head. */
  async prepare(attempt: string, headSha: string): Promise<Workspace> {
    const ws = this.paths(attempt, headSha);
    rmSync(ws.root, { recursive: true, force: true });
    mkdirSync(ws.files, { recursive: true });
    await this.#git(ws, ["init", "--quiet"]);
    await this.#git(ws, ["fetch", "--quiet", "--no-tags", "--depth=1", this.#remote.url, ws.headSha]);
    await this.#git(ws, ["update-ref", "HEAD", ws.headSha]);
    await this.#git(ws, ["read-tree", ws.headSha]);
    await this.#git(ws, ["checkout-index", "--all", "--force"]);
    return ws;
  }

  async headTree(ws: Workspace): Promise<string> {
    return requireSha((await this.#git(ws, ["rev-parse", `${ws.headSha}^{tree}`])).trim());
  }

  /** Stages everything the worker left and describes it against the source head. */
  async diff(ws: Workspace): Promise<{ treeSha: string; files: DiffFile[]; text: string; truncated: boolean }> {
    await this.#git(ws, ["add", "--all"]);
    const treeSha = requireSha((await this.#git(ws, ["write-tree"])).trim());
    const range = ["--cached", "--no-renames", "--no-ext-diff", "--no-textconv", ws.headSha];
    const raw = (await this.#git(ws, ["diff", "--raw", "-z", ...range])).split("\0").filter(Boolean);
    const numstat = new Map<string, { additions: number; deletions: number; binary: boolean }>();
    for (const entry of (await this.#git(ws, ["diff", "--numstat", "-z", ...range])).split("\0").filter(Boolean)) {
      const [added = "", removed = "", ...path] = entry.split("\t");
      const binary = added === "-";
      numstat.set(path.join("\t"), { additions: binary ? 0 : Number(added), deletions: binary ? 0 : Number(removed), binary });
    }
    const files: DiffFile[] = [];
    for (let index = 0; index + 1 < raw.length; index += 2) {
      const [oldMode = "", newMode = "", , , letter = ""] = (raw[index] ?? "").replace(/^:/, "").split(" ");
      const path = raw[index + 1] ?? "";
      const status = letter === "A" ? "added" : letter === "D" ? "deleted" : letter === "T" ? "type_changed" : "modified";
      const stats = numstat.get(path) ?? { additions: 0, deletions: 0, binary: false };
      const patch = stats.binary ? "" : await this.#git(ws, ["diff", "--unified=0", ...range, "--", `:(literal)${path}`]);
      const addedLines = patch
        .slice(patch.indexOf("\n@@"))
        .split("\n")
        .filter((line) => line.startsWith("+"))
        .map((line) => line.slice(1));
      files.push({ path, status, oldMode, newMode, addedLines: patch.includes("\n@@") ? addedLines : [], ...stats });
    }
    const full = redact(await this.#git(ws, ["diff", ...range]));
    return { treeSha, files, text: full.slice(0, MAX_DIFF_CHARS), truncated: full.length > MAX_DIFF_CHARS };
  }

  /** Runs the fixed checks on a fresh export of exactly the tree that would be published. */
  async check(ws: Workspace, treeSha: string, commands: readonly LocalCommand[]): Promise<LocalCheck[]> {
    const dir = join(ws.root, "verify");
    const index = join(ws.root, "verify.index");
    rmSync(dir, { recursive: true, force: true });
    rmSync(index, { force: true });
    mkdirSync(dir, { recursive: true });
    await this.#git(ws, ["read-tree", requireSha(treeSha)], { GIT_INDEX_FILE: index });
    await this.#git(ws, ["checkout-index", "--all", "--force", `--prefix=${dir}/`], { GIT_INDEX_FILE: index });
    const results: LocalCheck[] = [];
    for (const command of commands) {
      const run = await exec(command.argv, { cwd: dir, env: baseEnv(ws.root), timeoutMs: command.timeoutMs });
      results.push({
        name: command.name,
        status: run.timedOut ? "timeout" : run.code === 0 ? "passed" : "failed",
        exitCode: run.code,
        durationMs: run.durationMs,
        treeSha,
        outputTail: tail(`${run.stdout}\n${run.stderr}`.trim(), 4000)
      });
    }
    return results;
  }

  /** The same tree, parent, message and date always give the same commit id. */
  async commit(ws: Workspace, treeSha: string, message: string, date: string): Promise<string> {
    const who = { NAME: "NIGHTWATCH", EMAIL: "nightwatch@localhost" };
    const env = {
      GIT_AUTHOR_NAME: who.NAME,
      GIT_AUTHOR_EMAIL: who.EMAIL,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: who.NAME,
      GIT_COMMITTER_EMAIL: who.EMAIL,
      GIT_COMMITTER_DATE: date
    };
    const out = await this.#git(ws, ["commit-tree", requireSha(treeSha), "-p", ws.headSha, "-m", message], env);
    return requireSha(out.trim());
  }

  async remoteBranchSha(ws: Workspace, branch: string): Promise<string | null> {
    if (!BRANCH.test(branch)) throw new UpstreamError("malformed", "Unsafe branch name");
    const out = await this.#git(ws, ["ls-remote", this.#remote.url, `refs/heads/${branch}`]);
    const sha = out.split("\t")[0]?.trim();
    return sha ? requireSha(sha) : null;
  }

  /** Never forced: a branch that moved elsewhere makes this fail. */
  async push(ws: Workspace, commitSha: string, branch: string): Promise<void> {
    if (!BRANCH.test(branch)) throw new UpstreamError("malformed", "Unsafe branch name");
    await this.#git(ws, ["push", "--quiet", this.#remote.url, `${requireSha(commitSha)}:refs/heads/${branch}`]);
  }
}
