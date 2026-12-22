/** `npm run demo:console`: the console over a sample shift. Nothing shown is real evidence. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tick } from "../engine/shift.ts";
import { addSamplePull, createWorld, openSample } from "../sample/world.ts";
import { createApp } from "../server/app.ts";

const port = Number(process.env.PORT ?? 4173);
const dir = mkdtempSync(join(tmpdir(), "nightwatch-console-"));
createWorld(dir);
addSamplePull(dir, "feature/ci-tweak", "Run CI on every branch", {
  ".github/workflows/ci.yml": "name: ci\n",
  "src/money.js": "export const total = 0;\n"
});
const deps = openSample(dir);
await tick(deps);
await tick(deps);
deps.store.record(deps.run.runId, null, "run.stopped", { reason: "sample finished" });

createApp({
  store: deps.store,
  config: deps.config,
  webRoot: join(dirname(fileURLToPath(import.meta.url)), "../../dist/web")
}).listen(port, "127.0.0.1", () => console.log(`SAMPLE console: http://127.0.0.1:${port}`));
