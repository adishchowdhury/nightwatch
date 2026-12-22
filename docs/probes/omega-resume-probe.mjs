/**
 * Verification probe for docs/INTEGRATION_NOTES.md. Not product code (written by Claude
 * during preflight). Hard-kills a real, model-free Omega workflow and resumes it, then
 * counts how often each side effect ran.
 *
 *   npm ci && node docs/probes/omega-resume-probe.mjs
 */
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
  workflowRunStoreToolJournal
} from "@future-agi/omega-core";

const STEPS = ["observe", "repair", "publish"];
const effectsPath = (dir) => join(dir, "effects.log");
const effects = (dir) => (existsSync(effectsPath(dir)) ? readFileSync(effectsPath(dir), "utf8").trim().split("\n") : []);
const forever = () => new Promise(() => setInterval(() => {}, 1000));

/** `killPoint`: "mid-tool" hangs inside publish; "before-checkpoint" hangs after repair succeeded. */
function build(dir, variant, killPoint) {
  const tools = new ToolRegistry();
  for (const name of STEPS) {
    tools.register(
      tool({
        name,
        description: name,
        inputSchema: { key: "string" },
        ...(name === "publish" && variant === "idempotent" ? { annotations: { idempotent: true } } : {}),
        execute: async () => {
          appendFileSync(effectsPath(dir), `${name}\n`);
          if (killPoint === "mid-tool" && name === "publish") {
            writeFileSync(join(dir, "ready-to-kill"), "");
            await forever();
          }
          return { done: name };
        }
      })
    );
  }
  const workflow = defineWorkflow({
    id: "probe",
    name: "probe",
    steps: [
      inputStep(),
      ...STEPS.map((name) => toolStep(name, name, { arguments: { key: "k" } })),
      outputStep("final", { inputFrom: "nodes.publish.content" })
    ]
  }).workflow;
  const store = new FileWorkflowRunStore(join(dir, "runs.json"));
  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools, providers: new ProviderRegistry() }),
    journal: variant === "nojournal" ? false : workflowRunStoreToolJournal(store, "shift-probe"),
    onEvent: (event) => {
      if (event.kind !== "workflow.checkpointed") return undefined;
      if (killPoint === "before-checkpoint" && event.checkpoint.completedNodeIds.includes("repair")) {
        writeFileSync(join(dir, "ready-to-kill"), "");
        return forever();
      }
      writeFileSync(join(dir, "checkpoint.tmp"), JSON.stringify(event.checkpoint));
      renameSync(join(dir, "checkpoint.tmp"), join(dir, "checkpoint.json"));
      return undefined;
    }
  });
  return { runner, workflow };
}

async function crashAndResume(killPoint, variant) {
  const dir = mkdtempSync(join(tmpdir(), "nightwatch-probe-"));
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "child", dir, variant, killPoint], {
    stdio: ["ignore", "ignore", "inherit"]
  });
  const exited = new Promise((resolve) => child.once("exit", (code, signal) => resolve(signal ?? code)));
  for (let i = 0; i < 400 && !existsSync(join(dir, "ready-to-kill")); i++) await new Promise((r) => setTimeout(r, 25));
  child.kill("SIGKILL");
  const signal = await exited;
  const checkpoint = JSON.parse(readFileSync(join(dir, "checkpoint.json"), "utf8"));
  const { runner, workflow } = build(dir, variant);
  const out = await runner.resume(workflow, { input: checkpoint.state.input }, { checkpoint });
  const error = out.error ?? out.steps?.find((step) => step.error)?.error;
  console.log(
    `${killPoint} / ${variant}:`,
    JSON.stringify({ signal, completed: checkpoint.completedNodeIds, effects: effects(dir), status: out.status, error })
  );
}

const [mode, dir, variant, killPoint] = process.argv.slice(2);
if (mode === "child") {
  const { runner, workflow } = build(dir, variant, killPoint);
  await runner.run(workflow, { input: { id: "1" } });
} else {
  for (const v of ["plain", "idempotent", "nojournal"]) await crashAndResume("mid-tool", v);
  for (const v of ["plain", "nojournal"]) await crashAndResume("before-checkpoint", v);
}
