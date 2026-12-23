import { useState } from "react";
import type { LedgerEvent } from "../../../src/storage/store.ts";
import type { ShiftView, TaskCard } from "../../../src/server/views.ts";
import {
  IntegrationHealth,
  Metric,
  ModeBadge,
  ProofRail,
  RunnerBadge,
  Sha,
  StatusPill,
  TaskTable,
  Time
} from "../components.tsx";

export function EventList({ events, now }: { events: LedgerEvent[]; now: number }) {
  if (events.length === 0) return <p className="empty">No events yet.</p>;
  return (
    <ul className="events">
      {events.map((event) => (
        <li key={event.seq}>
          <span className="seq">{event.seq}</span>
          <span className="event-type">{event.type}</span>
          <Time at={event.at} now={now} />
        </li>
      ))}
    </ul>
  );
}

export function CommandCenter({ shift, now }: { shift: ShiftView; now: number }) {
  if (!shift.run) {
    return (
      <section className="panel">
        <h1>No shift has started</h1>
        <p>Check the setup, then start one from a terminal. This console only reads.</p>
        <pre>npm run preflight{"\n"}npm run runner -- start</pre>
        <p>
          <a href="#/policy">What NIGHTWATCH is allowed to do</a>
        </p>
      </section>
    );
  }
  const { counts, measures } = shift;
  const focus = shift.tasks[0];
  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">{shift.run.runId}</p>
          <h1>Shift command center</h1>
        </div>
        <a className="button" href="#/brief">
          View morning brief
        </a>
      </header>
      <div className="strip">
        <ModeBadge mode={shift.run.mode} />
        <RunnerBadge state={shift.runner.state} />
        <span>
          Last event <Time at={shift.runner.lastEventAt} now={now} />
        </span>
        <span className="muted">Polls every {shift.runner.pollSeconds}s</span>
      </div>
      <div className="metrics">
        <Metric label="Eligible rescues" value={counts.eligible} hint={`of ${counts.discovered} failing PRs found`} />
        <Metric label="Ready for review" value={counts.ready} hint="verified on the current commit" />
        <Metric label="Needs a person" value={counts.needsPerson} hint="denied, failed or out of attempts" />
        <Metric
          label="Observed span"
          value={measures ? `${measures.durationMinutes} min` : "—"}
          hint={measures ? `largest gap ${measures.largestGapMinutes} min` : "no events"}
        />
      </div>
      {focus ? (
        <Focus task={focus} />
      ) : (
        <section className="panel">
          <p className="empty">No eligible pull request found.</p>
          <p className="muted">
            Last event <Time at={shift.runner.lastEventAt} now={now} />. <a href="#/policy">Check the policy</a> if you
            expected one.
          </p>
        </section>
      )}
      <div className="columns">
        <section className="panel">
          <h2>Rescue queue</h2>
          <TaskTable tasks={shift.tasks.slice(0, 5)} now={now} />
          {shift.tasks.length > 5 && <a href="#/rescues">All {shift.tasks.length}</a>}
        </section>
        <section className="panel">
          <h2>Recent events</h2>
          <EventList events={shift.recent} now={now} />
          <a href="#/ledger">Full ledger</a>
        </section>
      </div>
      <section className="panel">
        <h2>Integration health</h2>
        <p className="muted">Observed from the ledger. The console does not probe these services.</p>
        <IntegrationHealth rows={shift.integrations} now={now} />
      </section>
    </>
  );
}

function Focus({ task }: { task: TaskCard }) {
  return (
    <section className="panel">
      <div className="row">
        <h2>
          #{task.pr} {task.title}
        </h2>
        <StatusPill status={task.status} />
      </div>
      <ProofRail steps={task.rail} />
      <p className="facts">
        <span>
          Source <Sha value={task.headSha} />
        </span>
        <span>
          Candidate <Sha value={task.commitSha} />
        </span>
        <span>
          Attempt {task.attempt} of {task.maxAttempts}
        </span>
      </p>
      {task.note && <p className="note">{task.note}</p>}
      <a className="button" href={`#/tasks/${task.id}`}>
        Inspect proof capsule
      </a>
    </section>
  );
}

const TABS: Array<[string, string, (task: TaskCard) => boolean]> = [
  ["all", "All", () => true],
  [
    "progress",
    "In progress",
    (t) => !["READY_FOR_REVIEW", "DENIED", "NEEDS_HUMAN", "FAILED", "STALE", "EXHAUSTED", "CANCELLED"].includes(t.status)
  ],
  ["ready", "Ready", (t) => t.status === "READY_FOR_REVIEW"],
  ["person", "Needs a person", (t) => ["NEEDS_HUMAN", "FAILED", "EXHAUSTED"].includes(t.status)],
  ["denied", "Denied", (t) => t.status === "DENIED"],
  ["stale", "Stale", (t) => t.status === "STALE"]
];

export function filterTasks(tasks: TaskCard[], tab: string, query: string): TaskCard[] {
  const matches = TABS.find(([key]) => key === tab)?.[2] ?? (() => true);
  const needle = query.trim().toLowerCase();
  return tasks.filter(
    (task) =>
      matches(task) &&
      (needle === "" || `#${task.pr} ${task.title} ${task.headSha} ${task.commitSha ?? ""}`.toLowerCase().includes(needle))
  );
}

export function RescueDesk({ shift, now }: { shift: ShiftView; now: number }) {
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const tasks = filterTasks(shift.tasks, tab, query);
  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">{shift.repo}</p>
          <h1>Rescue desk</h1>
        </div>
        <ModeBadge mode={shift.run?.mode} />
      </header>
      <div className="toolbar">
        <input
          type="search"
          aria-label="Search by PR number, title or SHA"
          placeholder="Search number, title or SHA"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && setQuery("")}
        />
        <div className="tabs" role="group" aria-label="Filter by state">
          {TABS.map(([key, label, matches]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label} {shift.tasks.filter(matches).length}
            </button>
          ))}
        </div>
      </div>
      <section className="panel">
        {tasks.length === 0 && shift.tasks.length > 0 ? (
          <p className="empty">
            Nothing matches.{" "}
            <button
              type="button"
              className="linklike"
              onClick={() => {
                setTab("all");
                setQuery("");
              }}
            >
              Clear the filters
            </button>
          </p>
        ) : (
          <TaskTable tasks={tasks} now={now} />
        )}
      </section>
    </>
  );
}
