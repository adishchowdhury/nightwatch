/** Operator configuration. Unknown keys and missing values stop the runner. */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { REPO_NAME } from "../adapters/github.ts";

const relativePrefix = z
  .string()
  .regex(/^[A-Za-z0-9_][A-Za-z0-9_./-]*\/$/, "must be a relative directory ending in /")
  .refine((value) => !value.split("/").includes(".."), "must not contain ..");

const policySchema = z.strictObject({
  version: z.string().min(1),
  allowedPaths: z.array(relativePrefix).min(1),
  maxFiles: z.number().int().min(1).max(20).default(4),
  maxChangedLines: z.number().int().min(1).max(1000).default(150),
  maxAttempts: z.number().int().min(1).max(5).default(2),
  branchPrefix: z.string().regex(/^[a-z][a-z0-9/-]*\/$/).default("nightwatch/rescue/"),
  requiredChecks: z.array(z.strictObject({ name: z.string().min(1), appSlug: z.string().min(1) })).min(1),
  localCommands: z
    .array(
      z.strictObject({
        name: z.string().min(1),
        argv: z.array(z.string().min(1)).min(1),
        timeoutMs: z.number().int().min(1000).max(900_000).default(300_000)
      })
    )
    .min(1)
});

export const configSchema = z.strictObject({
  version: z.literal(1),
  stateDir: z.string().min(1).default(".nightwatch"),
  pollSeconds: z.number().int().min(1).max(3600).default(60),
  gateTimeoutMinutes: z.number().int().min(1).max(240).default(30),
  repo: z.strictObject({
    fullName: z.string().regex(REPO_NAME, "must be owner/name"),
    /**
     * The operator's statement that they wrote and reviewed this repository. Its tests run on
     * this machine without a container, so no other repository is accepted.
     */
    ownedFixture: z.literal(true),
    sonarProjectKey: z.string().min(1),
    policy: policySchema
  }),
  worker: z
    .strictObject({
      binary: z.string().min(1).default("tirion"),
      maxModelRequests: z.number().int().min(1).max(200).default(30),
      timeoutMinutes: z.number().int().min(1).max(60).default(15),
      passEnv: z.array(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/)).default([])
    })
    .prefault({})
});

export type Config = z.infer<typeof configSchema>;

const NEVER_PASSED = /^(GH_|GITHUB_|SONAR_)/i;

export function parseConfig(value: unknown): Config {
  const parsed = configSchema.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
    throw new Error(`Invalid configuration: ${issues.join("; ")}`);
  }
  const leaked = parsed.data.worker.passEnv.filter((name) => NEVER_PASSED.test(name));
  if (leaked.length > 0) throw new Error(`worker.passEnv must not hand repository credentials to the worker: ${leaked}`);
  return parsed.data;
}

export function loadConfig(path: string): Config {
  return parseConfig(JSON.parse(readFileSync(path, "utf8")));
}
