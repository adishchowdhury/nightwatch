/**
 * Verification probe for docs/INTEGRATION_NOTES.md. Not product code (written by Claude
 * during preflight). Runs a stand-in CLI through Omega's CommandSubagentRunner and reports
 * argv handling, environment isolation, timeout cleanup and output capture. Linux only
 * (reads /proc). This does not test Tirion.
 *
 *   npm ci && node docs/probes/omega-worker-probe.mjs
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CommandSubagentRunner, LocalSandbox, createShellSubagentProfile } from "@future-agi/omega-core";

const SELF = fileURLToPath(import.meta.url);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function standInCli(flag) {
  let stdin = "";
  for await (const chunk of process.stdin) stdin += chunk;
  if (flag === "--hang") {
    const grandchild = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { stdio: "ignore" });
    console.log(`grandchild=${grandchild.pid}`);
    setInterval(() => {}, 1000);
  } else if (flag === "--flood") {
    process.stdout.write("x".repeat(20 * 1024 * 1024));
  } else {
    console.log(
      JSON.stringify({
        stdin,
        args: process.argv.slice(3),
        secretVisible: Boolean(process.env.FAKE_SECRET),
        envKeys: Object.keys(process.env).sort()
      })
    );
  }
}

function processState(pid) {
  try {
    return readFileSync(`/proc/${pid}/status`, "utf8").match(/^State:\s*(.*)$/m)[1];
  } catch {
    return "gone";
  }
}

async function probe() {
  process.env.FAKE_SECRET = "not-a-real-secret";
  const root = mkdtempSync(join(tmpdir(), "nightwatch-worker-"));
  const sandbox = new LocalSandbox({ mode: "local", root, inheritEnv: false });
  const run = (args) =>
    new CommandSubagentRunner().run({
      task: "TASK-ON-STDIN",
      sandbox,
      profile: createShellSubagentProfile({
        id: "worker",
        name: "worker",
        command: process.execPath,
        args: [SELF, "cli", ...args],
        timeoutMs: 3000,
        env: { HOME: join(root, "worker-home") }
      })
    });

  const normal = await run(["a;echo INJECTED", "$(id)"]);
  console.log("normal:", normal.status, normal.stdout.trim());

  const hang = await run(["--hang"]);
  const pid = Number(/grandchild=(\d+)/.exec(hang.stdout)?.[1]);
  const early = processState(pid);
  await sleep(4000);
  console.log("hang:", JSON.stringify({ status: hang.status, timedOut: hang.timedOut, grandchildAtReturn: early, grandchildAfter4s: processState(pid) }));

  const flood = await run(["--flood"]);
  console.log("flood:", JSON.stringify({ status: flood.status, written: 20 * 1024 * 1024, retainedChars: flood.stdout.length }));
}

if (process.argv[2] === "cli") await standInCli(process.argv[3]);
else await probe();
