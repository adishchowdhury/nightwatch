import type { TaskView } from "../../../src/server/views.ts";
import { ExternalLink, ProofRail, Sha, StatusPill, Time } from "../components.tsx";

export function verdictSentence(task: TaskView): string {
  if (task.verdict === "ready") return `Ready for review: every required check verified for ${task.commitSha?.slice(0, 8)}.`;
  if (task.verdict === "stale") return "Stale: the evidence belongs to an older commit.";
  if (task.verdict === "blocked") return "Blocked: a required check did not pass.";
  if (task.verdict === "waiting") return "Waiting: some required evidence has not arrived.";
  if (task.verdict === "unknown") return "Unknown: the evidence cannot show that this is ready.";
  return "No verdict: there is no candidate to check.";
}

export function Diff({ text, truncated }: { text: string; truncated: boolean }) {
  if (!text) return <p className="empty">No diff was recorded.</p>;
  return (
    <>
      <pre className="diff" tabIndex={0} aria-label="Repair diff">
        {text.split("\n").map((line, index) => {
          const kind =
            line.startsWith("+") && !line.startsWith("+++")
              ? "add"
              : line.startsWith("-") && !line.startsWith("---")
                ? "remove"
                : line.startsWith("@@") || line.startsWith("diff ")
                  ? "hunk"
                  : "context";
          return (
            <span key={index} className={`line-${kind}`}>
              {line}
              {"\n"}
            </span>
          );
        })}
      </pre>
      {truncated && <p className="note">The diff is longer than what was kept. See the candidate pull request.</p>}
    </>
  );
}

export function Detail({ task, now }: { task: TaskView; now: number }) {
  return (
    <>
      <p className="crumbs">
        <a href="#/rescues">Rescue desk</a> / #{task.pr}
      </p>
      <header className="page-head">
        <div>
          <h1>{task.title}</h1>
          <p className="facts">
            <ExternalLink href={task.sourceUrl}>Source PR #{task.pr}</ExternalLink> Head <Sha value={task.headSha} /> Base{" "}
            {task.baseRef} <Sha value={task.baseSha} /> Attempt {task.attempt} of {task.maxAttempts}
          </p>
        </div>
        <div className="row">
          <StatusPill status={task.status} />
          {task.candidateUrl && <ExternalLink href={task.candidateUrl}>Candidate pull request</ExternalLink>}
        </div>
      </header>
      <section className={`banner verdict-${task.verdict ?? "none"}`}>
        <strong>{verdictSentence(task)}</strong>
        {task.verifiedAt && (
          <span className="muted">
            {" "}
            Checked <Time at={task.verifiedAt} now={now} />.
          </span>
        )}
        {task.reasons.length > 0 && (
          <details open>
            <summary>Why this verdict</summary>
            <ul>
              {task.reasons.map((reason, index) => (
                <li key={index}>
                  <code>{reason.code}</code> {reason.detail}
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="muted">Approval happens in GitHub. A passing gate does not prove there are no bugs.</p>
      </section>
      <section className="panel">
        <ProofRail steps={task.rail} />
        {task.note && <p className="note">{task.note}</p>}
      </section>

      <section className="panel">
        <h2>1. The failure</h2>
        <p>Failed checks on the source commit: {task.failedChecks.join(", ") || "none recorded"}.</p>
        <ul>
          {task.admission.map((reason, index) => (
            <li key={index}>
              <code>{reason.code}</code> {reason.detail}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>2. The repair</h2>
        {task.worker ? (
          <p>
            Worker <code>{task.worker.worker}</code>: {task.worker.outcome} in {Math.round(task.worker.durationMs / 1000)}s
            {task.worker.sessionId ? `, session ${task.worker.sessionId}` : ""}.{" "}
            <span className="muted">Its own summary, not verification: {task.worker.summary}</span>
          </p>
        ) : (
          <p className="empty">No worker has run for this attempt.</p>
        )}
        {task.patch && (
          <>
            <p>
              Changed: {task.patch.files.join(", ") || "nothing"}. Policy {task.patch.admitted ? "admitted" : "refused"} it.
            </p>
            <Diff text={task.patch.text} truncated={task.patch.truncated} />
          </>
        )}
      </section>

      <section className="panel">
        <h2>3. The verification</h2>
        {task.localChecks.length === 0 ? (
          <p className="empty">No local check has run.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Local check</th>
                <th scope="col">Result</th>
                <th scope="col">Exit</th>
                <th scope="col">Time</th>
                <th scope="col">Tested tree</th>
              </tr>
            </thead>
            <tbody>
              {task.localChecks.map((check) => (
                <tr key={check.name}>
                  <td>{check.name}</td>
                  <td>{check.status}</td>
                  <td>{check.exitCode ?? "—"}</td>
                  <td>{(check.durationMs / 1000).toFixed(1)}s</td>
                  <td>
                    <Sha value={check.treeSha} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <h3>SonarQube</h3>
        {task.sonar ? (
          <>
            <p>
              {task.sonar.status}: {task.sonar.reason}. Analysed commit <Sha value={task.sonar.sha} />
            </p>
            {task.sonar.conditions.length === 0 ? (
              <p className="muted">The service reported no condition values.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col">Condition</th>
                    <th scope="col">Result</th>
                    <th scope="col">Measured</th>
                    <th scope="col">Threshold</th>
                  </tr>
                </thead>
                <tbody>
                  {task.sonar.conditions.map((condition) => (
                    <tr key={condition.metric}>
                      <td>{condition.metric}</td>
                      <td>{condition.status}</td>
                      <td>{condition.actual ?? "—"}</td>
                      <td>
                        {condition.comparator} {condition.threshold ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        ) : (
          <p className="empty">No SonarQube verdict has been read.</p>
        )}
      </section>

      <section className="panel">
        <h2>External effects</h2>
        {task.effects.length === 0 ? (
          <p className="empty">Nothing outside this machine was attempted.</p>
        ) : (
          <ul className="events">
            {task.effects.map((effect) => (
              <li key={effect.key}>
                <span className="event-type">{effect.kind}</span>
                <span>{effect.doneAt ? "confirmed" : "intent recorded, not confirmed"}</span>
                <Time at={effect.doneAt ?? effect.intentAt} now={now} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
