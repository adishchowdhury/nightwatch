/** `npm run demo:pull-the-plug`: sample data, real SIGKILL, real Git, SQLite and Omega. */
import { BOUNDARIES, killAndResume } from "../sample/crash.ts";

console.log("SAMPLE MODE: stand-in GitHub, SonarQube and worker. Not evidence of a live run.\n");
console.log("The process kills itself with SIGKILL, then a new process resumes from disk.\n");

for (const boundary of BOUNDARIES) {
  const outcome = await killAndResume(boundary);
  console.log(`Killed at ${boundary} (${outcome.signal}), then resumed:`);
  console.log(`  task status         ${outcome.status}`);
  console.log(`  worker invocations  ${outcome.workerInvocations}`);
  console.log(`  candidate branches  ${outcome.candidateBranches}`);
  console.log(`  candidate PRs       ${outcome.candidatePulls}`);
  console.log(`  effects performed   ${outcome.performed.join(", ") || "none"}`);
  console.log(`  effects reconciled  ${outcome.reconciled.join(", ") || "none"}\n`);
}
