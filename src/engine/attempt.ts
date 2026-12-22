/**
 * One repair attempt as an Omega workflow of tool steps: prepare, repair, verify, publish.
 * Every step is safe to run again: it returns a stored outcome, or compares the remote state
 * with what it intended before acting. That is what allows the tools to be marked idempotent.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner,
  FileWorkflowRunStore,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
  workflowRunStoreToolJournal,
  type AgentWorkflowCheckpoint
} from "@future-agi/omega-core";
import { UpstreamError } from "../adapters/ports.ts";
import { attemptId, candidateBranch, pullMarker } from "../domain/identity.ts";
import { admitPatch } from "../domain/policy.ts";
import type { LocalCheck, WorkerReceipt } from "../domain/types.ts";
import type { Task } from "../storage/store.ts";
import { retryOrExhaust, type Deps } from "./deps.ts";
import { repairPrompt } from "./prompt.ts";

const STEPS = ["prepare", "repair", "verify", "publish"] as const;
type StepName = (typeof STEPS)[number];
type StepBody = (deps: Deps, task: Task) => Promise<string>;

async function prepare(deps: Deps, task: Task): Promise<string> {
  if (task.status !== "QUEUED" && task.status !== "RETRY_QUEUED") return "already prepared";
  const id = attemptId(task.taskId, task.attempt);
  const ws = await deps.workspaces.prepare(id, task.headSha);
  const baseline = await deps.workspaces.check(ws, await deps.workspaces.headTree(ws), deps.config.repo.policy.localCommands);
  deps.store.record(task.runId, task.taskId, "attempt.baseline", {
    attempt: task.attempt,
    checks: baseline.map((check) => ({ name: check.name, status: check.status }))
  });
  deps.store.transition(task.taskId, "WORKSPACE_READY", { data: { baseline } });
  return "workspace ready";
}

async function repair(deps: Deps, task: Task): Promise<string> {
  if (task.status !== "WORKSPACE_READY" && task.status !== "REPAIRING") return "repair not due";
  const id = attemptId(task.taskId, task.attempt);
  const key = `repair:${id}`;
  const { effect, interrupted } = deps.store.intend(task, "repair", key, { worker: deps.worker.name });
  if (effect.doneAt !== null) return "repair already recorded";
  if (interrupted) {
    deps.store.record(task.runId, task.taskId, "repair.interrupted", {
      attempt: task.attempt,
      action: "discard the partial workspace and invoke the worker again"
    });
  }
  deps.store.transition(task.taskId, "REPAIRING");
  // A half-written patch from a killed call is never kept: start again from a clean copy.
  const existing = deps.workspaces.paths(id, task.headSha);
  const ws = interrupted || !existsSync(existing.files) ? await deps.workspaces.prepare(id, task.headSha) : existing;
  const current = deps.store.getTask(task.taskId);
  const receipt = await deps.worker.repair({
    workspace: ws.files,
    prompt: repairPrompt(current, deps.config.repo.policy, current.data.baseline ?? []),
    label: id
  });
  await deps.onBoundary?.("repair_unrecorded");
  deps.store.update(task.taskId, { worker: receipt });
  deps.store.confirm(task, key, receipt, "performed");
  return `worker ${receipt.outcome}`;
}

function summarize(checks: readonly LocalCheck[]): string {
  return checks
    .filter((check) => check.status !== "passed")
    .map((check) => `local check ${check.name} ${check.status}:\n${check.outputTail}`)
    .join("\n\n");
}

async function verify(deps: Deps, task: Task): Promise<string> {
  if (!["REPAIRING", "PATCH_RECORDED", "LOCAL_VERIFY"].includes(task.status)) return "verification not due";
  const id = attemptId(task.taskId, task.attempt);
  const receipt = deps.store.effect(`repair:${id}`)?.receipt as WorkerReceipt | null | undefined;
  if (!receipt || receipt.outcome !== "completed") {
    const why = `The worker did not finish: ${receipt?.summary ?? "no receipt"}`;
    deps.store.transition(task.taskId, "NEEDS_HUMAN", { data: { note: why }, detail: why });
    return "worker incomplete";
  }
  const ws = deps.workspaces.paths(id, task.headSha);
  if (deps.workspaces.hasNestedGit(ws)) return needsHuman(deps, task, "Patch refused: the worker created a .git entry");
  const { treeSha, files, text, truncated } = await deps.workspaces.diff(ws);
  const admission = admitPatch(files, deps.config.repo.policy);
  const patch = { ...admission, files: files.map((file) => file.path), treeSha, text, truncated };
  deps.store.transition(task.taskId, "PATCH_RECORDED", { data: { patch } });
  if (!admission.admitted) {
    const why = `Patch refused: ${admission.reasons.map((reason) => `${reason.code} (${reason.detail})`).join(", ")}`;
    deps.store.transition(task.taskId, "NEEDS_HUMAN", { data: { note: why }, detail: admission.reasons });
    return "patch refused";
  }
  deps.store.transition(task.taskId, "LOCAL_VERIFY");
  const checks = await deps.workspaces.check(ws, treeSha, deps.config.repo.policy.localCommands);
  const current = deps.store.update(task.taskId, { localChecks: checks });
  if (checks.some((check) => check.status !== "passed")) {
    retryOrExhaust(deps, current, summarize(checks));
    return "local checks failed";
  }
  return "local checks passed";
}

function needsHuman(deps: Deps, task: Task, why: string): string {
  deps.store.transition(task.taskId, "NEEDS_HUMAN", { data: { note: why }, detail: why });
  return why;
}

async function publish(deps: Deps, task: Task): Promise<string> {
  if (!["LOCAL_VERIFY", "PUBLISH_INTENT", "PUBLISHED"].includes(task.status)) return "nothing to publish";
  const { store, github, workspaces, config } = deps;
  const { observation, patch } = task.data;
  const checks = task.data.localChecks ?? [];
  if (!patch?.admitted || checks.length === 0 || checks.some((check) => check.status !== "passed")) {
    return "not publishable";
  }
  const repo = config.repo.fullName;
  const source = await github.getPull(repo, task.prNumber);
  const baseSha = await github.getBranchSha(repo, observation.pull.baseRef);
  if (source.state !== "open" || source.headSha !== task.headSha || baseSha !== observation.pull.baseSha) {
    store.transition(task.taskId, "STALE", { detail: "The source PR or its base changed before publishing" });
    return "stale";
  }
  const id = attemptId(task.taskId, task.attempt);
  const branch = candidateBranch(config.repo.policy.branchPrefix, task.prNumber, task.taskId, task.attempt);
  const ws = workspaces.paths(id, task.headSha);
  store.transition(task.taskId, "PUBLISH_INTENT");

  const title = `NIGHTWATCH: repair failing checks of #${task.prNumber}`;
  const commitKey = `commit:${id}`;
  const planned = store.intend(task, "commit", commitKey, { treeSha: patch.treeSha, date: deps.now().toISOString() });
  const { treeSha, date } = planned.effect.request as { treeSha: string; date: string };
  const commitSha = await workspaces.commit(ws, treeSha, `${title}\n\nTask: ${task.taskId}`, date);
  store.confirm(task, commitKey, { commitSha }, planned.interrupted ? "reconciled" : "performed");

  const pushKey = `push:${id}`;
  if (store.intend(task, "push", pushKey, { branch, commitSha }).effect.doneAt === null) {
    const remote = await workspaces.remoteBranchSha(branch);
    if (remote === commitSha) store.confirm(task, pushKey, { branch, commitSha }, "reconciled");
    else if (remote !== null) return needsHuman(deps, task, `Branch ${branch} already holds another commit`);
    else {
      await workspaces.push(ws, commitSha, branch);
      await deps.onBoundary?.("branch_pushed");
      store.confirm(task, pushKey, { branch, commitSha }, "performed");
    }
  }

  const pullKey = `pull:${id}`;
  const marker = pullMarker(task.taskId);
  const intent = store.intend(task, "pull", pullKey, { branch, base: observation.pull.baseRef });
  let pull = intent.effect.receipt as { number: number; url: string } | null;
  if (!pull) {
    const existing = await github.findPullByBranch(repo, branch);
    if (existing) {
      if (existing.headSha !== commitSha || !existing.body.includes(marker)) {
        return needsHuman(deps, task, `Pull request #${existing.number} on ${branch} is not the one intended`);
      }
      pull = { number: existing.number, url: existing.url };
      store.confirm(task, pullKey, pull, "reconciled");
    } else {
      const created = await github.createPull(repo, {
        head: branch,
        base: observation.pull.baseRef,
        title,
        body: [
          `Candidate repair for #${task.prNumber} at \`${task.headSha}\`.`,
          "",
          `Policy \`${config.repo.policy.version}\`, worker \`${deps.worker.name}\`, attempt ${task.attempt}.`,
          "Not verified yet: readiness needs the required checks and a SonarQube analysis of this commit.",
          "NIGHTWATCH never merges. Review and merge here.",
          "",
          marker
        ].join("\n")
      });
      await deps.onBoundary?.("pull_created");
      pull = { number: created.number, url: created.url };
      store.confirm(task, pullKey, pull, "performed");
    }
  }

  const candidate = { attempt: task.attempt, branch, treeSha, commitSha, prNumber: pull.number, prUrl: pull.url };
  store.transition(task.taskId, "PUBLISHED", { data: { candidate } });
  store.transition(task.taskId, "WAITING_GATE");
  return "published";
}

const BODIES: Record<StepName, StepBody> = { prepare, repair, verify, publish };

export interface AttemptResult {
  ok: boolean;
  /** Set when not ok. A retryable failure leaves the task where it is for the next tick. */
  error?: { message: string; retryable: boolean };
}

export async function runAttempt(deps: Deps, taskId: string): Promise<AttemptResult> {
  const task = deps.store.getTask(taskId);
  const ordinal = task.attempt;
  const id = attemptId(taskId, ordinal);
  let failure: unknown;

  const tools = new ToolRegistry();
  for (const name of STEPS) {
    tools.register(
      tool({
        name,
        description: `NIGHTWATCH ${name} step`,
        inputSchema: { attempt: "string" },
        annotations: { idempotent: true },
        execute: async () => {
          try {
            const current = deps.store.getTask(taskId);
            const outcome = current.attempt === ordinal ? await BODIES[name](deps, current) : "attempt superseded";
            return { outcome };
          } catch (error) {
            failure = error;
            throw error;
          }
        }
      })
    );
  }
  const workflow = defineWorkflow({
    id: "nightwatch-attempt",
    name: "nightwatch-attempt",
    steps: [
      inputStep(),
      ...STEPS.map((name) => toolStep(name, name, { arguments: { attempt: id } })),
      outputStep("final", { inputFrom: "nodes.publish.content" })
    ]
  }).workflow;

  const checkpointDir = join(deps.stateDir, "checkpoints");
  mkdirSync(checkpointDir, { recursive: true });
  const checkpointPath = join(checkpointDir, `${id}.json`);
  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools, providers: new ProviderRegistry() }),
    journal: workflowRunStoreToolJournal(new FileWorkflowRunStore(join(deps.stateDir, "omega-runs.json")), id),
    onEvent: (event) => {
      if (event.kind !== "workflow.checkpointed") return;
      writeFileSync(`${checkpointPath}.tmp`, JSON.stringify(event.checkpoint));
      renameSync(`${checkpointPath}.tmp`, checkpointPath);
    }
  });

  let output;
  if (existsSync(checkpointPath)) {
    const checkpoint = JSON.parse(readFileSync(checkpointPath, "utf8")) as AgentWorkflowCheckpoint;
    deps.store.record(task.runId, taskId, "workflow.resumed", { attempt: ordinal, completed: checkpoint.completedNodeIds });
    output = await runner.resume(workflow, { input: checkpoint.state.input ?? { attempt: id } }, { checkpoint });
  } else {
    output = await runner.run(workflow, { input: { attempt: id } });
  }
  if (output.status === "succeeded" && failure === undefined) return { ok: true };
  const message = failure instanceof Error ? failure.message : `Workflow ${output.status}: ${output.statusReason ?? ""}`;
  return { ok: false, error: { message, retryable: failure instanceof UpstreamError && failure.retryable } };
}
