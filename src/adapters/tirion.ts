/**
 * The repair worker: the Tirion CLI, supervised by Omega's subagent runner. It gets the task on
 * stdin and only the environment listed here, so it never sees GitHub or Sonar tokens.
 */
import { CommandSubagentRunner, LocalSandbox, createShellSubagentProfile } from "@future-agi/omega-core";
import { z } from "zod";
import { tail } from "../domain/redact.ts";
import type { WorkerReceipt } from "../domain/types.ts";
import type { RepairRequest, WorkerPort } from "./ports.ts";

const resultSchema = z.object({
  schema_version: z.literal(1),
  exit_code: z.number(),
  outcome: z.object({ status: z.string() }),
  sandbox_degraded: z.boolean(),
  approval_bypass: z.boolean(),
  final_text: z.string().optional(),
  session_id: z.string().optional(),
  error: z.string().optional()
});

export interface TirionOptions {
  binary: string;
  maxModelRequests: number;
  timeoutSeconds: number;
  home: string;
  /** Names of environment variables Tirion may see, such as its model key and proxy settings. */
  passEnv: readonly string[];
}

export function tirionArgs(options: Pick<TirionOptions, "maxModelRequests" | "timeoutSeconds">): string[] {
  return [
    "--prompt",
    "-",
    "--format",
    "result-json",
    "--access",
    "workspace",
    "--shell-sandbox",
    "required",
    "--prompt-permission-mode",
    "fail-on-ask",
    "--max-model-requests",
    String(options.maxModelRequests),
    "--timeout",
    String(options.timeoutSeconds),
    "--no-subagents",
    "--no-memory-auto-save",
    "--allow-network=deny"
  ];
}

/** Completed only when the process and its own report both say so, with the sandbox intact. */
export function readResult(stdout: string, exitCode: number): Pick<WorkerReceipt, "outcome" | "sessionId" | "summary"> {
  const failed = (summary: string) => ({ outcome: "failed" as const, sessionId: null, summary });
  let json: unknown;
  try {
    json = JSON.parse(stdout.trim());
  } catch {
    return failed(`No result record (exit ${exitCode})`);
  }
  const parsed = resultSchema.safeParse(json);
  if (!parsed.success) return failed(`Unrecognised result record (exit ${exitCode})`);
  const record = parsed.data;
  const sessionId = record.session_id ?? null;
  const problem =
    exitCode !== 0 || record.exit_code !== 0 || record.outcome.status !== "completed"
      ? (record.error ?? `status ${record.outcome.status}, exit ${exitCode}`)
      : record.sandbox_degraded
        ? "The command sandbox was degraded"
        : record.approval_bypass
          ? "An approval was bypassed"
          : null;
  if (problem) return { outcome: "failed", sessionId, summary: tail(problem, 600) };
  return { outcome: "completed", sessionId, summary: tail(record.final_text ?? "Tirion reported no final text", 1000) };
}

export class TirionWorker implements WorkerPort {
  readonly name = "tirion";
  readonly #options: TirionOptions;

  constructor(options: TirionOptions) {
    this.#options = options;
  }

  async repair(request: RepairRequest): Promise<WorkerReceipt> {
    const env: Record<string, string> = { HOME: this.#options.home, PATH: process.env.PATH ?? "/usr/bin:/bin" };
    for (const name of this.#options.passEnv) {
      const value = process.env[name];
      if (value) env[name] = value;
    }
    const timeoutMs = (this.#options.timeoutSeconds + 30) * 1000;
    const run = await new CommandSubagentRunner().run({
      task: request.prompt,
      sandbox: new LocalSandbox({ mode: "local", root: request.workspace, inheritEnv: false }),
      profile: createShellSubagentProfile({
        id: "tirion",
        name: "tirion",
        command: this.#options.binary,
        args: tirionArgs(this.#options),
        timeoutMs,
        env
      })
    });
    if (run.timedOut || run.exitCode === 143) {
      return { worker: this.name, outcome: "timed_out", sessionId: null, summary: "Time limit reached", durationMs: run.durationMs };
    }
    return { worker: this.name, durationMs: run.durationMs, ...readResult(run.stdout, run.exitCode) };
  }
}
