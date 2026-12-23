/**
 * Builds the console as a set of static files, for a host that only serves files.
 *
 * It runs a real sample shift and writes each API payload next to the built page. Nothing is
 * live: the result is a frozen snapshot of sample data, and the page says so.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { tick } from "../engine/shift.ts";
import { addSamplePull, createWorld, openSample } from "../sample/world.ts";
import { briefView, policyView, shiftView, taskView } from "../server/views.ts";

const out = resolve(process.argv[2] ?? "dist/web");
const work = mkdtempSync(join(tmpdir(), "nightwatch-static-"));

function write(path: string, body: unknown): void {
  const file = join(out, "api", "v1", `${path}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(body));
}

try {
  createWorld(work);
  addSamplePull(work, "feature/ci-tweak", "Run the suite on every branch", {
    ".github/workflows/ci.yml": "name: ci\non: [push]\n",
    "src/money.js": "export const total = 0;\n"
  });
  const deps = openSample(work);
  await tick(deps);
  await tick(deps);
  deps.store.record(deps.run.runId, null, "run.stopped", { reason: "sample finished" });

  const shift = shiftView(deps.store, deps.config);
  write("health", { ok: true, mode: deps.run.mode, static: true });
  write("shift", shift);
  write("events", { events: deps.store.events(deps.run.runId) });
  write("brief", briefView(deps.store, deps.config, new Date()));
  write("policy", policyView(deps.config));
  for (const task of shift.tasks) write(`tasks/${task.id}`, taskView(deps.store, deps.config, task.id));

  console.log(`Wrote ${shift.tasks.length + 5} payloads under ${join(out, "api/v1")}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
