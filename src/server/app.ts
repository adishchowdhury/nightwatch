/**
 * The console's server: GET only, this machine only. It changes nothing and holds no token.
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import type { Config } from "../engine/config.ts";
import type { Store } from "../storage/store.ts";
import { briefView, policyView, shiftView, taskView } from "./views.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json"
};

const HEADERS = {
  "content-security-policy": "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store"
};

export interface AppOptions {
  store: Store;
  config: Config;
  webRoot: string;
  now?: () => Date;
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { ...HEADERS, "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const problem = (response: ServerResponse, status: number, code: string, message: string) =>
  send(response, status, { error: { code, message } });

/** Refuses other host names, so a web page cannot reach this server through DNS rebinding. */
function localHost(request: IncomingMessage): boolean {
  const host = (request.headers.host ?? "").replace(/:\d+$/, "");
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
}

function api(options: AppOptions, path: string, response: ServerResponse): void {
  const { store, config } = options;
  if (path === "health") return send(response, 200, { ok: true, version: 1 });
  if (path === "shift") return send(response, 200, shiftView(store, config));
  if (path === "brief") return send(response, 200, briefView(store, config, (options.now ?? (() => new Date()))()));
  if (path === "policy") return send(response, 200, policyView(config));
  if (path === "events") {
    const run = store.latestRun();
    const events = run ? store.events(run.runId).filter((event) => event.type !== "heartbeat") : [];
    return send(response, 200, { events: events.slice(-500) });
  }
  const task = /^tasks\/([a-f0-9]{32})$/.exec(path);
  const view = task ? taskView(store, config, task[1]!) : null;
  if (view) return send(response, 200, view);
  return problem(response, 404, "not_found", "No such resource");
}

function file(webRoot: string, path: string, response: ServerResponse): void {
  const root = resolve(webRoot);
  let target = resolve(join(root, path));
  if (target !== root && !target.startsWith(root + sep)) return problem(response, 404, "not_found", "No such file");
  if (!existsSync(target) || statSync(target).isDirectory()) target = join(root, "index.html");
  if (!existsSync(target)) return problem(response, 503, "not_built", "Run `npm run build` first");
  response.writeHead(200, { ...HEADERS, "content-type": TYPES[extname(target)] ?? "application/octet-stream" });
  createReadStream(target).pipe(response);
}

export function createApp(options: AppOptions): Server {
  return createServer((request, response) => {
    if (!localHost(request)) return problem(response, 421, "wrong_host", "Local connections only");
    if (request.method !== "GET") return problem(response, 405, "read_only", "This console cannot change anything");
    try {
      const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
      if (path.startsWith("/api/v1/")) return api(options, path.slice("/api/v1/".length), response);
      return file(options.webRoot, path, response);
    } catch (error) {
      console.error(error);
      return problem(response, 500, "internal", "The ledger could not be read");
    }
  });
}
