import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { tick } from "../../src/engine/shift.ts";
import { addSamplePull, createWorld, openSample } from "../../src/sample/world.ts";
import { createApp } from "../../src/server/app.ts";
import type { BriefView, ShiftView, TaskView } from "../../src/server/views.ts";

const dir = mkdtempSync(join(tmpdir(), "nightwatch-app-"));
let port = 0;
let app: ReturnType<typeof createApp>;

function get(path: string, options: { method?: string; host?: string } = {}) {
  return new Promise<{ status: number; body: string; type: string }>((resolve, reject) => {
    const call = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: options.method ?? "GET",
        headers: { host: options.host ?? `127.0.0.1:${port}` }
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, body, type: String(response.headers["content-type"]) })
        );
      }
    );
    call.on("error", reject);
    call.end();
  });
}

before(async () => {
  createWorld(dir);
  addSamplePull(dir, "feature/ci", "Change CI", { ".github/workflows/ci.yml": "name: ci\n" });
  const deps = openSample(dir);
  await tick(deps);
  await tick(deps);
  mkdirSync(join(dir, "web"));
  writeFileSync(join(dir, "web", "index.html"), "<title>console</title>");
  writeFileSync(join(dir, "secret.txt"), "not served");
  app = createApp({ store: deps.store, config: deps.config, webRoot: join(dir, "web") });
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  port = (app.address() as AddressInfo).port;
});

after(() => {
  app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("console server", () => {
  test("serves the shift, a task, the brief, events and the policy from the ledger", async () => {
    const shift = JSON.parse((await get("/api/v1/shift")).body) as ShiftView;
    assert.equal(shift.run?.mode, "sample");
    assert.deepEqual(shift.counts, { discovered: 2, eligible: 1, ready: 0, needsPerson: 1, inProgress: 1 });
    const repaired = shift.tasks.find((task) => task.status === "WAITING_GATE")!;
    const view = JSON.parse((await get(`/api/v1/tasks/${repaired.id}`)).body) as TaskView;
    assert.match(view.patch!.text, /\+ {2}return sum \* \(1 - discount\);/);
    assert.equal(view.verdict, "unknown");
    assert.equal(view.rail.find((step) => step.key === "repair")?.label, "Repair");
    const brief = JSON.parse((await get("/api/v1/brief")).body) as BriefView;
    assert.equal(brief.review.length, 1);
    assert.equal(brief.notFixed.length, 1);
    assert.match((await get("/api/v1/events")).body, /task\.discovered/);
    assert.match((await get("/api/v1/policy")).body, /nightwatch\/rescue\//);
    assert.equal((await get("/api/v1/health")).status, 200);
  });

  test("cannot change anything and answers only local hosts", async () => {
    assert.equal((await get("/api/v1/shift", { method: "POST" })).status, 405);
    assert.equal((await get("/api/v1/shift", { host: "attacker.example" })).status, 421);
    assert.equal((await get("/api/v1/tasks/unknown")).status, 404);
  });

  test("serves only the built files", async () => {
    assert.match((await get("/anything")).body, /console/);
    for (const path of ["/%2e%2e/secret.txt", "/..%2fsecret.txt", "/%2e%2e%2fsecret.txt"]) {
      assert.ok(!(await get(path)).body.includes("not served"), path);
    }
  });
});
