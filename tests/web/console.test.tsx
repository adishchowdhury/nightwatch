/** Renders every screen over a sample ledger and checks what an operator would read. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { tick } from "../../src/engine/shift.ts";
import { addSamplePull, createWorld, openSample } from "../../src/sample/world.ts";
import { briefView, policyView, shiftView, taskView } from "../../src/server/views.ts";
import { App, load, parseRoute, Shell, type Data } from "../../web/src/App.tsx";
import { ExternalLink, when } from "../../web/src/components.tsx";
import { Diff, verdictSentence } from "../../web/src/screens/detail.tsx";
import { filterTasks } from "../../web/src/screens/overview.tsx";
import { filterEvents, headline, Ledger } from "../../web/src/screens/reports.tsx";

const dir = mkdtempSync(join(tmpdir(), "nightwatch-web-"));
let data: Data;
let repaired: string;

before(async () => {
  createWorld(dir);
  addSamplePull(dir, "feature/ci", "<img src=x onerror=alert(1)>", { ".github/workflows/ci.yml": "name: ci\n" });
  const deps = openSample(dir);
  await tick(deps);
  await tick(deps);
  const shift = shiftView(deps.store, deps.config);
  repaired = shift.tasks.find((task) => task.status === "WAITING_GATE")!.id;
  data = {
    shift,
    task: taskView(deps.store, deps.config, repaired)!,
    events: deps.store.events(deps.run.runId),
    brief: briefView(deps.store, deps.config, new Date()),
    policy: policyView(deps.config)
  };
});
after(() => rmSync(dir, { recursive: true, force: true }));

const render = (page: string, value: Data | null = data, error: string | null = null) =>
  renderToStaticMarkup(<Shell page={page} data={value} now={Date.now()} error={error} observedAt={null} />);

describe("screens", () => {
  test("every screen marks sample data", () => {
    for (const page of ["", "rescues", "tasks", "ledger", "brief", "policy"]) assert.match(render(page), /SAMPLE/, page);
  });

  test("command center shows the queue and names the real worker", () => {
    const html = render("");
    assert.match(html, /sample-scripted \(not Tirion\)/);
    assert.match(html, /of 2 failing PRs found/);
    assert.ok(!html.includes(">Tirion<"), "a scripted repair is never labelled Tirion");
  });

  test("untrusted titles are text, not markup", () => {
    const html = render("rescues");
    assert.ok(!html.includes("<img src=x"));
    assert.match(html, /&lt;img src=x/);
  });

  test("the capsule explains the verdict and shows the repair diff", () => {
    const html = render("tasks");
    assert.match(html, /cannot show that this is ready/);
    assert.match(html, /not_live/);
    assert.match(html, /line-add/);
    assert.match(html, /Approval happens in GitHub/);
    assert.ok(!html.includes("Merge"), "there is no merge action");
  });

  test("brief and policy say what was not done and what is never done", () => {
    assert.match(render("brief"), /What we did not fix/);
    assert.match(render("brief"), /not evidence of a real run/);
    assert.match(render("policy"), /Merge, force push/);
  });

  test("shows loading, onboarding and a lost connection honestly", () => {
    assert.match(render("", null), /Loading/);
    const empty: Data = { shift: { ...data.shift, run: null, tasks: [] } };
    assert.match(render("", empty), /No shift has started/);
    assert.match(render("", data, "503"), /last data read/);
    const quiet = renderToStaticMarkup(<Ledger events={[]} now={0} />);
    assert.match(quiet, /No recovery events recorded/);
  });

  test("the app starts in a loading state", (context) => {
    const before = globalThis.window;
    Object.assign(globalThis, { window: { location: { hash: "#/brief" } } });
    context.after(() => Object.assign(globalThis, { window: before }));
    assert.match(renderToStaticMarkup(<App />), /Loading/);
  });
});

describe("helpers", () => {
  test("routes, filters and sentences", () => {
    assert.deepEqual(parseRoute("#/tasks/abc"), { page: "tasks", id: "abc" });
    assert.deepEqual(parseRoute(""), { page: "", id: "" });
    assert.equal(filterTasks(data.shift.tasks, "denied", "").length, 1);
    assert.equal(filterTasks(data.shift.tasks, "all", "discount").length, 1);
    assert.equal(filterTasks(data.shift.tasks, "progress", "").length, 1);
    assert.ok(filterEvents(data.events!, "effect", "push").every((event) => event.type.startsWith("effect.")));
    assert.match(headline(data.brief!), /0 of 2 ready/);
    assert.match(verdictSentence({ ...data.task!, verdict: "ready" }), /every required check/);
    for (const verdict of ["stale", "blocked", "waiting", null] as const) {
      assert.ok(verdictSentence({ ...data.task!, verdict }).length > 0);
    }
  });

  test("relative times and links", () => {
    const now = Date.parse("2026-01-02T00:00:00Z");
    assert.equal(when(null, now), "never");
    assert.equal(when("2026-01-01T23:59:30Z", now), "30s ago");
    assert.equal(when("2026-01-01T23:00:00Z", now), "1h 0m ago");
    assert.equal(when("2025-12-30T00:00:00Z", now), "3d ago");
    const link = (href: string) => renderToStaticMarkup(<ExternalLink href={href}>x</ExternalLink>);
    assert.match(link("https://github.com/o/r/pull/1"), /<a /);
    for (const href of ["javascript:alert(1)", "http://github.com/x", "https://github.com.evil.example/x", "sample://pull/1"]) {
      assert.ok(!link(href).includes("<a "), href);
    }
    assert.match(renderToStaticMarkup(<Diff text="" truncated={false} />), /No diff/);
    assert.match(renderToStaticMarkup(<Diff text="+a" truncated />), /longer than what was kept/);
  });

  test("loads only what the page needs and fails loudly", async (context) => {
    const asked: string[] = [];
    context.mock.method(globalThis, "fetch", async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify({ events: [] }));
    });
    await load("ledger", "");
    await load("tasks", "abc");
    await load("brief", "");
    await load("policy", "");
    assert.ok(asked.includes("/api/v1/tasks/abc"));
    context.mock.method(globalThis, "fetch", async () => new Response("", { status: 500 }));
    await assert.rejects(load("", ""), /500/);
  });
});
