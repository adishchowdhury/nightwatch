import { useState } from "react";
import type { TaskView } from "../../../src/server/views.ts";
import {
  CapsuleShield,
  CopyButton,
  EvidenceChips,
  EvidenceDrawer,
  ExternalLink,
  ProofRail,
  Sha,
  StatusPill,
  Time,
  type DrawerContent
} from "../components.tsx";

export function verdictSentence(task: TaskView): string {
  if (task.verdict === "ready") return `Ready for review: every required check verified for ${task.commitSha?.slice(0, 8)}.`;
  if (task.verdict === "stale") return "Stale: the evidence belongs to an older commit.";
  if (task.verdict === "blocked") return "Blocked: a required check did not pass.";
  if (task.verdict === "waiting") return "Waiting: some required evidence has not arrived.";
  if (task.verdict === "unknown") return "Unknown: the evidence cannot show that this is ready.";
  return "No verdict: there is no candidate to check.";
}

const TONE: Record<string, string> = {
  ready: "pass",
  blocked: "fail",
  stale: "warn",
  waiting: "warn",
  unknown: "unknown"
};

function lineKind(line: string): string {
  if (line.startsWith("+") && !line.startsWith("+++")) return "add";
  if (line.startsWith("-") && !line.startsWith("---")) return "remove";
  if (line.startsWith("@@") || line.startsWith("diff ")) return "hunk";
  return "context";
}

export function Diff({
  text,
  truncated,
  maxLines,
  numbered = false
}: {
  text: string;
  truncated: boolean;
  maxLines?: number;
  numbered?: boolean;
}) {
  if (!text) return <p className="empty">No diff was recorded.</p>;
  const all = text.split("\n");
  const lines = maxLines ? all.slice(0, maxLines) : all;
  return (
    <>
      <pre className="diff" tabIndex={0} aria-label="Repair diff">
        {lines.map((line, index) => (
          <span key={index} className={`line-${lineKind(line)}`}>
            {numbered && <span className="ln" aria-hidden="true">{String(index + 1).padStart(4, " ")}</span>}
            {line}
            {"\n"}
          </span>
        ))}
      </pre>
      {maxLines && all.length > maxLines && <p className="muted">Showing {maxLines} of {all.length} lines.</p>}
      {truncated && <p className="note">The diff is longer than what was kept. See the candidate pull request.</p>}
    </>
  );
}

const TABS = ["Overview", "Diff", "Evidence", "Timeline"] as const;
type Tab = (typeof TABS)[number];

function stepEvidence(task: TaskView, key: string): unknown {
  if (key === "detect") return { failedChecks: task.failedChecks, sourceHead: task.headSha, baseRef: task.baseRef };
  if (key === "scope") return { policy: task.policyVersion, decision: task.admission };
  if (key === "repair") return task.worker ?? { worker: "none has run" };
  if (key === "local") return { patch: task.patch?.files ?? [], checks: task.localChecks };
  if (key === "candidate") return { commit: task.commitSha, url: task.candidateUrl, effects: task.effects };
  if (key === "sonar") return task.sonar ?? { sonar: "no verdict read" };
  return { verdict: task.verdict, reasons: task.reasons };
}

export function Detail({ task, now }: { task: TaskView; now: number }) {
  const [tab, setTab] = useState<Tab>("Overview");
  const [drawer, setDrawer] = useState<DrawerContent | null>(null);
  const [attempt, setAttempt] = useState<number | null>(null);
  const tone = TONE[task.verdict ?? ""] ?? "unknown";
  const present = task.evidence.filter((slot) => slot.present).length;
  const shown = attempt ?? task.attempt;
  const timeline = task.events.filter((event) => {
    if (attempt === null) return true;
    const ordinal = (event.payload as { attempt?: number }).attempt;
    return ordinal === undefined || ordinal === attempt;
  });

  return (
    <>
      <p className="crumbs">
        <a href="#/rescues">Rescue desk</a> / #{task.pr}
      </p>

      <section className={`capsule tone-${tone}`}>
        <CapsuleShield tone={tone} complete={present} total={task.evidence.length} />
        <div className="capsule-body">
          <h1>{task.title}</h1>
          <p className="facts">
            <ExternalLink href={task.sourceUrl}>Source PR #{task.pr}</ExternalLink>
            <span>
              head <Sha value={task.headSha} />
            </span>
            <span>
              base {task.baseRef} <Sha value={task.baseSha} />
            </span>
            <span>policy {task.policyVersion}</span>
            <StatusPill status={task.status} />
          </p>
          <p className="verdict-line">{verdictSentence(task)}</p>
          <p className="facts">
            <span className="muted">
              Evidence {present} of {task.evidence.length} present · checksum <Sha value={task.capsuleHash} />
            </span>
            <CopyButton text={task.capsuleHash} label="capsule checksum" />
            {task.verifiedAt && (
              <span className="muted">
                checked <Time at={task.verifiedAt} now={now} />
              </span>
            )}
          </p>
          <EvidenceChips slots={task.evidence} />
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
          <p className="muted">
            Approval happens in GitHub. A passing gate does not prove there are no bugs. The checksum identifies this
            evidence; it is not a cryptographic guarantee.
          </p>
          {task.candidateUrl && (
            <p>
              <ExternalLink href={task.candidateUrl}>Open the candidate on GitHub</ExternalLink>
            </p>
          )}
        </div>
      </section>

      <section className="panel">
        <ProofRail steps={task.rail} onSelect={(step) => setDrawer({ title: step.label, body: stepEvidence(task, step.key) })} />
        <p className="muted">Select a step to read what the ledger stored for it.</p>
        {task.note && <p className="note">{task.note}</p>}
      </section>

      {task.attempts.length > 1 && (
        <section className="panel">
          <h2>Attempts</h2>
          <div className="tabs" role="group" aria-label="Attempt">
            <button type="button" aria-pressed={attempt === null} onClick={() => setAttempt(null)}>
              All
            </button>
            {task.attempts.map((entry) => (
              <button
                key={entry.attempt}
                type="button"
                aria-pressed={attempt === entry.attempt}
                onClick={() => setAttempt(entry.attempt)}
              >
                Attempt {entry.attempt}
                {entry.current ? " (latest)" : ""}
              </button>
            ))}
          </div>
          {attempt !== null && attempt !== task.attempt && (
            <p className="note">
              Historical attempt {shown}. The capsule above always shows the latest attempt, {task.attempt}.
            </p>
          )}
        </section>
      )}

      <div className="tabs tabs-main" role="tablist" aria-label="Capsule sections">
        {TABS.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </div>

      {tab === "Overview" && (
        <>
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
            {task.baseline.length > 0 && (
              <p className="muted">
                Before any repair, locally: {task.baseline.map((check) => `${check.name} ${check.status}`).join(", ")}.
              </p>
            )}
          </section>

          <section className="panel">
            <h2>2. The repair</h2>
            {task.worker ? (
              <>
                <p>
                  Worker <code>{task.worker.worker}</code>: {task.worker.outcome} in{" "}
                  {Math.round(task.worker.durationMs / 1000)}s
                  {task.worker.sessionId ? `, session ${task.worker.sessionId}` : ""}.
                </p>
                <details>
                  <summary>Worker&rsquo;s own explanation (not independent verification)</summary>
                  <p className="muted">{task.worker.summary}</p>
                </details>
              </>
            ) : (
              <p className="empty">No worker has run for this attempt.</p>
            )}
            {task.patch && (
              <>
                <p>
                  {task.patch.files.length} file(s) changed, policy {task.patch.admitted ? "admitted" : "refused"} the diff.
                </p>
                <Diff text={task.patch.text} truncated={task.patch.truncated} maxLines={40} />
              </>
            )}
          </section>

          <section className="panel">
            <h2>3. The verification</h2>
            {task.localChecks.length === 0 ? (
              <p className="empty">No local check has run.</p>
            ) : (
              <table>
                <caption className="visually-hidden">Local checks</caption>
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
                      <td data-label="Local check">{check.name}</td>
                      <td data-label="Result">{check.status}</td>
                      <td data-label="Exit">{check.exitCode ?? "—"}</td>
                      <td data-label="Time">{(check.durationMs / 1000).toFixed(1)}s</td>
                      <td data-label="Tested tree">
                        <Sha value={check.treeSha} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h3>Required checks on the candidate commit</h3>
            {task.checks.length === 0 ? (
              <p className="empty">No required check has reported for this commit.</p>
            ) : (
              <ul className="events">
                {task.checks.map((check) => (
                  <li key={`${check.appSlug}/${check.name}`}>
                    <span className="event-type">{check.name}</span>
                    <span>{check.conclusion ?? "running"}</span>
                    <span className="muted">{check.appSlug}</span>
                    <ExternalLink href={check.url}>open</ExternalLink>
                  </li>
                ))}
              </ul>
            )}

            <h3>SonarQube</h3>
            {task.sonar ? (
              <>
                <p>
                  {task.sonar.status}: {task.sonar.reason}. Analysed commit <Sha value={task.sonar.sha} />
                </p>
                {task.sonar.conditions.length === 0 ? (
                  <p className="muted">Condition values not exposed by the API for this analysis.</p>
                ) : (
                  <table>
                    <caption className="visually-hidden">Quality gate conditions</caption>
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
                          <td data-label="Condition">{condition.metric}</td>
                          <td data-label="Result">{condition.status}</td>
                          <td data-label="Measured">{condition.actual ?? "—"}</td>
                          <td data-label="Threshold">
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
        </>
      )}

      {tab === "Diff" && (
        <section className="panel">
          <h2>Repair diff</h2>
          <p className="muted">
            Only what the repair worker changed. The candidate pull request also carries the original author&rsquo;s
            commits, which are not NIGHTWATCH&rsquo;s work.
          </p>
          {task.diffFiles.length > 0 && (
            <ul className="files">
              {task.diffFiles.map((file) => (
                <li key={file.path}>
                  <code>{file.path}</code>
                  <span className="plus">+{file.added}</span>
                  <span className="minus">&minus;{file.removed}</span>
                  <span className={file.allowed ? "pill tone-pass" : "pill tone-fail"}>
                    {file.allowed ? "path allowed" : "path not in the patch record"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Diff text={task.patch?.text ?? ""} truncated={task.patch?.truncated ?? false} numbered />
          {task.patch?.text && <CopyButton text={task.patch.text} label="the diff" />}
        </section>
      )}

      {tab === "Evidence" && (
        <section className="panel">
          <h2>Receipts</h2>
          <ul className="receipts">
            {task.evidence.map((slot) => (
              <li key={slot.key}>
                <button type="button" onClick={() => setDrawer({ title: slot.label, body: stepEvidence(task, slot.key) })}>
                  <span className={slot.present ? "dot dot-observed" : "dot dot-not_observed"} aria-hidden="true" />
                  <span className="int-name">{slot.label}</span>
                  <span className="muted">{slot.detail}</span>
                </button>
              </li>
            ))}
          </ul>
          <h3>External effects</h3>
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
      )}

      {tab === "Timeline" && (
        <section className="panel">
          <h2>Timeline</h2>
          {timeline.length === 0 ? (
            <p className="empty">No events for this attempt.</p>
          ) : (
            <ul className="ledger">
              {timeline.map((event) => (
                <li key={event.seq}>
                  <details>
                    <summary>
                      <span className="seq">{event.seq}</span>
                      <span className="event-type">{event.type}</span>
                      <Time at={event.at} now={now} />
                    </summary>
                    <pre>{JSON.stringify(event.payload, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <EvidenceDrawer content={drawer} onClose={() => setDrawer(null)} />
    </>
  );
}
