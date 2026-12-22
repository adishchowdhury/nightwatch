import {
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleMinus,
  CircleX,
  Clock,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  LoaderCircle,
  type LucideIcon
} from "lucide-react";
import type { ReactNode } from "react";
import type { RailStep, StepState, TaskCard } from "../../src/server/views.ts";

export function when(iso: string | null | undefined, now: number): string {
  if (!iso) return "never";
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

/** Relative time, with the exact UTC timestamp on hover. */
export function Time({ at, now }: { at: string | null | undefined; now: number }) {
  return at ? (
    <time dateTime={at} title={at}>
      {when(at, now)}
    </time>
  ) : (
    <span className="muted">never</span>
  );
}

export function Sha({ value }: { value: string | null }) {
  return value ? (
    <code className="sha" title={value}>
      {value.slice(0, 8)}
    </code>
  ) : (
    <span className="muted">none</span>
  );
}

const SAFE_HOSTS = new Set(["github.com", "sonarcloud.io"]);

/** Only HTTPS links to the two providers are clickable. Anything else is shown as text. */
export function ExternalLink({ href, children }: { href: string | null; children: ReactNode }) {
  let safe = false;
  try {
    const url = new URL(href ?? "");
    safe = url.protocol === "https:" && SAFE_HOSTS.has(url.hostname);
  } catch {
    safe = false; // not a URL at all
  }
  return safe ? (
    <a href={href!} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  ) : (
    <span title={href ?? undefined}>{children}</span>
  );
}

type Tone = "pass" | "warn" | "fail" | "info" | "unknown";

const STATUS: Record<string, [Tone, LucideIcon, string]> = {
  DISCOVERED: ["info", LoaderCircle, "Discovered"],
  SCOPING: ["info", LoaderCircle, "Scoping"],
  QUEUED: ["info", Clock, "Queued"],
  WORKSPACE_READY: ["info", LoaderCircle, "Preparing"],
  REPAIRING: ["info", LoaderCircle, "Repairing"],
  PATCH_RECORDED: ["info", LoaderCircle, "Patch recorded"],
  LOCAL_VERIFY: ["info", LoaderCircle, "Testing locally"],
  PUBLISH_INTENT: ["info", LoaderCircle, "Publishing"],
  PUBLISHED: ["info", LoaderCircle, "Published"],
  WAITING_GATE: ["warn", Clock, "Awaiting checks"],
  READY_FOR_REVIEW: ["pass", ShieldCheck, "Ready for review"],
  RETRY_QUEUED: ["warn", Clock, "Retry queued"],
  DENIED: ["fail", ShieldAlert, "Denied by policy"],
  NEEDS_HUMAN: ["warn", TriangleAlert, "Needs a person"],
  FAILED: ["fail", CircleX, "Failed"],
  STALE: ["warn", Clock, "Stale"],
  CANCELLED: ["unknown", CircleMinus, "Cancelled"],
  EXHAUSTED: ["fail", CircleX, "Attempts used up"]
};

export function StatusPill({ status }: { status: string }) {
  const [tone, Icon, label] = STATUS[status] ?? ["unknown", CircleHelp, status];
  return (
    <span className={`pill tone-${tone}`}>
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  );
}

const RUNNER: Record<string, [Tone, string]> = {
  active: ["pass", "Runner active"],
  stopped: ["unknown", "Runner stopped"],
  offline: ["fail", "Runner offline: it ended without stopping"],
  not_started: ["unknown", "No shift started"]
};

export function RunnerBadge({ state }: { state: string }) {
  const [tone, label] = RUNNER[state] ?? ["unknown", state];
  return <span className={`pill tone-${tone}`}>{label}</span>;
}

export function ModeBadge({ mode }: { mode: string | undefined }) {
  if (!mode) return <span className="mode mode-none">NOT CONFIGURED</span>;
  return <span className={`mode mode-${mode}`}>{mode.toUpperCase()}</span>;
}

const STEP_ICON: Record<StepState, LucideIcon> = {
  done: CircleCheck,
  active: LoaderCircle,
  waiting: Clock,
  failed: CircleX,
  unknown: CircleHelp,
  pending: CircleDashed,
  skipped: CircleMinus
};

export function ProofRail({ steps }: { steps: RailStep[] }) {
  return (
    <ol className="rail" aria-label="Proof rail">
      {steps.map((step) => {
        const Icon = STEP_ICON[step.state];
        return (
          <li key={step.key} className={`rail-step step-${step.state}`}>
            <Icon size={18} aria-hidden="true" />
            <span className="rail-label">{step.label}</span>
            <span className="rail-note">{step.note || step.state}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Metric({ label, value, hint }: { label: string; value: ReactNode; hint: string }) {
  return (
    <div className="metric">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-hint">{hint}</span>
    </div>
  );
}

export function TaskTable({ tasks, now }: { tasks: TaskCard[]; now: number }) {
  if (tasks.length === 0) return <p className="empty">No pull requests here.</p>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Source PR</th>
            <th scope="col">Failed check</th>
            <th scope="col">Status</th>
            <th scope="col">Attempt</th>
            <th scope="col">Updated</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td>
                <a href={`#/tasks/${task.id}`}>
                  #{task.pr} {task.title}
                </a>
              </td>
              <td>{task.failedChecks.join(", ") || "—"}</td>
              <td>
                <StatusPill status={task.status} />
              </td>
              <td>
                {task.attempt} of {task.maxAttempts}
              </td>
              <td>
                <Time at={task.updatedAt} now={now} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
