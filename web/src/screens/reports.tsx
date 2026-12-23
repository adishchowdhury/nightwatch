import { useState } from "react";
import type { BriefView, PolicyView, TaskCard } from "../../../src/server/views.ts";
import type { LedgerEvent } from "../../../src/storage/store.ts";
import { ExternalLink, Metric, ModeBadge, Sha, StatusPill, Time } from "../components.tsx";

const CATEGORIES: Array<[string, string, RegExp]> = [
  ["all", "Everything", /./],
  ["task", "Task changes", /^task\./],
  ["effect", "External effects", /^effect\./],
  ["recovery", "Recovery", /resumed|reconciled|interrupted/],
  ["checks", "Checks", /^(readiness|attempt\.baseline)/],
  ["errors", "Errors", /error/]
];

export function filterEvents(events: LedgerEvent[], category: string, query: string): LedgerEvent[] {
  const pattern = CATEGORIES.find(([key]) => key === category)?.[2] ?? /./;
  const needle = query.trim().toLowerCase();
  return events.filter(
    (event) =>
      pattern.test(event.type) &&
      (needle === "" || `${event.type} ${event.taskId ?? ""} ${JSON.stringify(event.payload)}`.toLowerCase().includes(needle))
  );
}

export function Ledger({ events, now }: { events: LedgerEvent[]; now: number }) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const shown = filterEvents(events, category, query);
  const count = (type: string) => events.filter((event) => event.type === type).length;
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Recovery ledger</h1>
          <p className="facts">{events.length} events, heartbeats not shown</p>
        </div>
      </header>
      <section className="panel">
        {count("run.resumed") + count("workflow.resumed") + count("repair.interrupted") === 0 ? (
          <p className="empty">No recovery events recorded.</p>
        ) : (
          <div className="metrics">
            <Metric label="Restarts" value={count("run.resumed")} hint="of the runner" />
            <Metric label="Workflows resumed" value={count("workflow.resumed")} hint="from a checkpoint" />
            <Metric label="Effects reconciled" value={count("effect.reconciled")} hint="found done, not repeated" />
            <Metric label="Repairs redone" value={count("repair.interrupted")} hint="cut off before a receipt" />
          </div>
        )}
      </section>
      <div className="toolbar">
        <input type="search" aria-label="Search events" placeholder="Search events" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <section className="panel">
        {shown.length === 0 ? (
          <p className="empty">No events match.</p>
        ) : (
          <ul className="ledger">
            {shown.map((event) => (
              <li key={event.seq}>
                <details>
                  <summary>
                    <span className="seq">{event.seq}</span>
                    <span className="event-type">{event.type}</span>
                    <Time at={event.at} now={now} />
                    {event.taskId && <a href={`#/tasks/${event.taskId}`}>task {event.taskId.slice(0, 8)}</a>}
                  </summary>
                  <pre>{JSON.stringify(event.payload, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Item({ task }: { task: TaskCard }) {
  return (
    <li>
      <p className="row">
        <a href={`#/tasks/${task.id}`}>
          #{task.pr} {task.title}
        </a>
        <StatusPill status={task.status} />
      </p>
      <p>
        Source <Sha value={task.headSha} />
        {task.commitSha && (
          <>
            {" "}
            Candidate <Sha value={task.commitSha} /> <ExternalLink href={task.candidateUrl}>pull request</ExternalLink>
          </>
        )}
        {task.verdict && <> Verdict: {task.verdict}</>}
      </p>
      {task.note && <p className="note">{task.note}</p>}
    </li>
  );
}

export function headline(brief: BriefView): string {
  const { ready, needsPerson, inProgress, discovered } = brief.counts;
  if (discovered === 0) return "No failing pull request was found.";
  const parts = [`${ready} of ${discovered} ready for review`];
  if (inProgress) parts.push(`${inProgress} still waiting on checks or work`);
  if (needsPerson) parts.push(`${needsPerson} needing a person`);
  return `${parts.join(", ")}.`;
}

export function Brief({ brief }: { brief: BriefView }) {
  const m = brief.measures;
  if (!brief.run || !m) return <p className="panel empty">There is no shift to report on.</p>;
  return (
    <article className="brief">
      <header>
        <h1>Good morning. Here is what NIGHTWATCH found.</h1>
        <p>
          <ModeBadge mode={brief.run.mode} /> {brief.repo}, {brief.run.runId}, generated {brief.generatedAt}
        </p>
        {brief.run.mode !== "live" && <p className="note">This is {brief.run.mode} data. It is not evidence of a real run.</p>}
        <p className="headline">{headline(brief)}</p>
      </header>
      <div className="metrics">
        <Metric label="Checked" value={brief.counts.discovered} hint="failing pull requests" />
        <Metric label="Verified" value={brief.counts.ready} hint="ready for review" />
        <Metric label="Escalated" value={brief.counts.needsPerson} hint="need a person" />
        <Metric label="Restarts" value={m.resumes} hint="recorded" />
      </div>
      <h2>Review these next</h2>
      {brief.review.length === 0 ? <p>Nothing is waiting for review.</p> : <ul>{brief.review.map((t) => <Item key={t.id} task={t} />)}</ul>}
      <h2>What we did not fix</h2>
      {brief.notFixed.length === 0 ? <p>None observed.</p> : <ul>{brief.notFixed.map((t) => <Item key={t.id} task={t} />)}</ul>}
      <h2>How the shift held up</h2>
      <p>
        From {m.firstEventAt ?? "—"} to {m.lastEventAt ?? "—"}: {m.durationMinutes} minutes, {m.heartbeats} heartbeats,
        largest gap {m.largestGapMinutes} minutes.
      </p>
      <h2>The fine print</h2>
      <p>Model cost is not recorded. A person reviews and merges. Passing checks do not prove there are no bugs.</p>
      <p className="muted">Built from ledger events {brief.range?.[0]} to {brief.range?.[1]}.</p>
      <button type="button" className="button no-print" onClick={() => window.print()}>
        Print
      </button>
    </article>
  );
}

export function Policy({ view }: { view: PolicyView }) {
  const { policy } = view;
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Repository and policy</h1>
          <p className="facts">
            {view.repo}, Sonar project {view.sonarProjectKey}, policy {policy.version}
          </p>
        </div>
      </header>
      <div className="columns">
        <section className="panel">
          <h2>Permitted</h2>
          <ul>
            <li>Read pull requests and check results</li>
            <li>Repair files under {policy.allowedPaths.join(", ")}</li>
            <li>Push branches under {policy.branchPrefix}</li>
            <li>Open a candidate pull request</li>
          </ul>
        </section>
        <section className="panel">
          <h2>Never</h2>
          <ul>
            <li>Merge, force push or push to the base branch</li>
            <li>Act on forks</li>
            <li>Change workflows, dependencies, tool settings, security or infrastructure</li>
            <li>Delete, edit or skip existing tests, or suppress a rule</li>
          </ul>
        </section>
      </div>
      <section className="panel">
        <h2>Limits</h2>
        <ul>
          <li>
            {policy.maxAttempts} attempts, {policy.maxFiles} files, {policy.maxChangedLines} changed lines per repair
          </li>
          <li>Required checks: {policy.requiredChecks.map((c) => `${c.name} (${c.appSlug})`).join(", ")}</li>
          <li>Local checks: {policy.localCommands.map((c) => c.argv.join(" ")).join("; ")}</li>
        </ul>
        <p className="note">
          Tests run on this machine without a container, so only a repository you wrote and reviewed is accepted.
        </p>
        <pre>npm run preflight</pre>
      </section>
    </>
  );
}
