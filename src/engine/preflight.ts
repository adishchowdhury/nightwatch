/** Read-only checks before a shift. "unknown" means it could not be checked, not that it passed. */
import { GitHubRest } from "../adapters/github.ts";
import { SonarCloud } from "../adapters/sonar.ts";
import { baseEnv, exec } from "../adapters/exec.ts";
import type { Fetch } from "../adapters/http.ts";
import { redact } from "../domain/redact.ts";
import type { Config } from "./config.ts";

export interface Finding {
  level: "ok" | "fail" | "unknown";
  name: string;
  detail: string;
}

async function probe(name: string, work: () => Promise<string>): Promise<Finding> {
  try {
    return { level: "ok", name, detail: await work() };
  } catch (error) {
    return { level: "fail", name, detail: redact(error instanceof Error ? error.message : String(error)) };
  }
}

async function version(binary: string): Promise<string> {
  const result = await exec([binary, "--version"], {
    cwd: process.cwd(),
    env: baseEnv(process.env.HOME ?? "/tmp"),
    timeoutMs: 30_000
  });
  if (result.code !== 0) throw new Error(`${binary} --version exited ${result.code}`);
  return result.stdout.trim().split("\n")[0] ?? "";
}

export async function preflight(
  config: Config,
  env: Readonly<Record<string, string | undefined>>,
  fetcher?: Fetch
): Promise<Finding[]> {
  const findings: Finding[] = [];
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  const nodeOk = major > 22 || (major === 22 && minor >= 18);
  findings.push({ level: nodeOk ? "ok" : "fail", name: "node", detail: `${process.version}, needs 22.18 or newer` });
  findings.push(await probe("git", () => version("git")));
  findings.push(await probe("tirion", () => version(config.worker.binary)));
  findings.push({
    level: "unknown",
    name: "tirion model",
    detail: "Not checked here. Run `tirion auth status` and send one test prompt."
  });

  const github = env.GITHUB_TOKEN;
  findings.push(
    github
      ? await probe("github", async () => {
          const repo = await new GitHubRest(github, { fetch: fetcher }).getRepo(config.repo.fullName);
          if (!repo.canPush) throw new Error(`The token cannot push to ${repo.fullName}`);
          return `${repo.fullName}: push allowed, ${repo.private ? "private" : "public"}`;
        })
      : { level: "fail", name: "github", detail: "GITHUB_TOKEN is not set" }
  );
  const sonar = env.SONAR_TOKEN;
  findings.push(
    sonar
      ? await probe("sonarqube", async () => {
          await new SonarCloud(sonar, { fetch: fetcher }).ping(config.repo.sonarProjectKey);
          return `project ${config.repo.sonarProjectKey} is readable`;
        })
      : { level: "fail", name: "sonarqube", detail: "SONAR_TOKEN is not set" }
  );
  findings.push({
    level: "unknown",
    name: "branch protection",
    detail: "Not checked. Protect the base branch and require the checks in the policy."
  });
  return findings;
}
