/** npm run console -- [--config nightwatch.config.json] [--port 4173] */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig } from "../engine/config.ts";
import { Store } from "../storage/store.ts";
import { createApp } from "./app.ts";

const { values } = parseArgs({
  options: {
    config: { type: "string", default: "nightwatch.config.json" },
    port: { type: "string", default: "4173" }
  }
});
const config = loadConfig(values.config);
mkdirSync(config.stateDir, { recursive: true });
const app = createApp({
  store: new Store(join(config.stateDir, "ledger.db")),
  config,
  webRoot: join(dirname(fileURLToPath(import.meta.url)), "../../dist/web")
});
app.listen(Number(values.port), "127.0.0.1", () => {
  console.log(`NIGHTWATCH console: http://127.0.0.1:${values.port} (read-only)`);
});
