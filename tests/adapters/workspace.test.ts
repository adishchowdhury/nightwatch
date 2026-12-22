/** Git handling around code that may be hostile: what a test or worker could leave behind. */
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { GitWorkspaces } from "../../src/adapters/workspace.ts";
import { createWorld, sampleBranches, samplePulls } from "../../src/sample/world.ts";

const dir = mkdtempSync(join(tmpdir(), "nightwatch-git-"));
createWorld(dir);
after(() => rmSync(dir, { recursive: true, force: true }));

const head = () => samplePulls(dir)[0]!.headSha;
const workspaces = () => new GitWorkspaces(join(dir, "work"), { url: join(dir, "origin.git") });

describe("git workspaces", () => {
  test("do not read an attempt's Git settings when talking to the remote", async () => {
    const git = workspaces();
    const ws = await git.prepare("tampered", head());
    const marker = join(dir, "ran");
    // What a hostile test could write: redirect the remote and run a program.
    appendFileSync(
      join(ws.gitDir, "config"),
      `[url "/nowhere/"]\n\tinsteadOf = ${dir}/\n[core]\n\tsshCommand = touch ${marker}\n`
    );
    const commit = await git.commit(ws, await git.headTree(ws), "copy", "2026-01-01T00:00:00Z");
    await git.push(ws, commit, "nightwatch/rescue/safe");
    assert.ok(sampleBranches(dir).includes("nightwatch/rescue/safe"));
    assert.equal(await git.remoteBranchSha("nightwatch/rescue/safe"), commit);
    assert.ok(!existsSync(marker));
  });

  test("notice a repository planted inside the workspace", async () => {
    const git = workspaces();
    const ws = await git.prepare("nested", head());
    assert.equal(git.hasNestedGit(ws), false);
    mkdirSync(join(ws.files, "src/vendor/.GIT"), { recursive: true });
    writeFileSync(join(ws.files, "src/vendor/.GIT/config"), "");
    assert.equal(git.hasNestedGit(ws), true);
  });

  test("never force a branch that holds another commit, and refuse odd input", async () => {
    const git = workspaces();
    const ws = await git.prepare("diverged", head());
    const commit = await git.commit(ws, await git.headTree(ws), "other", "2026-01-02T00:00:00Z");
    await assert.rejects(git.push(ws, commit, "main"), /git push failed/);
    await assert.rejects(git.remoteBranchSha("--upload-pack=x"), /Unsafe branch/);
    await assert.rejects(git.prepare("../escape", head()), /Unsafe attempt/);
    await assert.rejects(git.prepare("bad", "HEAD"), /Not a commit id/);
  });
});
