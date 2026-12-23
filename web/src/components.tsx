import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleMinus,
  CircleX,
  Clock,
  Copy,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  LoaderCircle,
  X,
  type LucideIcon
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { EvidenceSlot, IntegrationRow, RailStep, StepState, TaskCard } from "../../src/server/views.ts";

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

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState<"idle" | "ok" | "fail">("idle");
  useEffect(() => {
    if (done === "idle") return;
    const timer = setTimeout(() => setDone("idle"), 1600);
    return () => clearTimeout(timer);
  }, [done]);
  const copy = () => {
    navigator.clipboard?.writeText(text).then(
      () => setDone("ok"),
      () => setDone("fail")
    );
  };
  return (
    <button type="button" className="copy" onClick={copy} aria-label={`Copy ${label}`}>
      {done === "ok" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      <span>{done === "ok" ? "Copied" : done === "fail" ? "Cannot copy" : "Copy"}</span>
    </button>
  );
}

export function Sha({ value, copyable = false }: { value: string | null; copyable?: boolean }) {
  if (!value) return <span className="muted">none</span>;
  return (
    <span className="sha-wrap">
      <code className="sha" title={value}>
        {value.slice(0, 8)}
      </code>
      {copyable && <CopyButton text={value} label="full value" />}
    </span>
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

/** Each node is a button when there is something to inspect behind it. */
export function ProofRail({ steps, onSelect }: { steps: RailStep[]; onSelect?: (step: RailStep) => void }) {
  return (
    <ol className="rail" aria-label="Proof rail">
      {steps.map((step) => {
        const Icon = STEP_ICON[step.state];
        const body = (
          <>
            <Icon size={18} aria-hidden="true" />
            <span className="rail-label">{step.label}</span>
            <span className="rail-note">{step.note || step.state}</span>
            <span className="rail-receipt">{step.receipt ? "receipt stored" : "\u00a0"}</span>
          </>
        );
        return (
          <li key={step.key} className={`rail-step step-${step.state}`}>
            {onSelect ? (
              <button type="button" onClick={() => onSelect(step)} aria-label={`${step.label}: ${step.note || step.state}`}>
                {body}
              </button>
            ) : (
              <span className="rail-static">{body}</span>
            )}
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

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="panel" aria-busy="true" aria-live="polite">
      <span className="visually-hidden">Loading</span>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="skeleton-row" />
      ))}
    </div>
  );
}

/** An original mark: three stacked plates for the layers of evidence, inside a shield. */
export function CapsuleShield({ tone, complete, total }: { tone: string; complete: number; total: number }) {
  return (
    <svg className={`shield tone-${tone}`} viewBox="0 0 48 56" width="48" height="56" role="img" aria-label={`${complete} of ${total} evidence present`}>
      <path d="M24 2 44 9v22c0 12-8 19-20 23C12 50 4 43 4 31V9Z" fill="none" stroke="currentColor" strokeWidth="2" />
      {[0, 1, 2].map((plate) => (
        <rect
          key={plate}
          x="14"
          y={16 + plate * 9}
          width="20"
          height="6"
          rx="1.5"
          fill="currentColor"
          opacity={complete > plate * (total / 3) ? 0.95 : 0.22}
        />
      ))}
    </svg>
  );
}

export function EvidenceChips({ slots }: { slots: EvidenceSlot[] }) {
  return (
    <ul className="chips" aria-label="Evidence completeness">
      {slots.map((slot) => (
        <li key={slot.key} className={slot.present ? "chip chip-on" : "chip chip-off"}>
          {slot.present ? <CircleCheck size={13} aria-hidden="true" /> : <CircleDashed size={13} aria-hidden="true" />}
          <span>{slot.label}</span>
          <span className="muted">{slot.detail}</span>
        </li>
      ))}
    </ul>
  );
}

export interface DrawerContent {
  title: string;
  body: unknown;
}

/** Right-hand inspector. Escape closes it and focus returns to where it came from. */
export function EvidenceDrawer({ content, onClose }: { content: DrawerContent | null; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!content) return;
    opener.current = document.activeElement;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [content, onClose]);

  if (!content) return null;
  const text = JSON.stringify(content.body, null, 2);
  return (
    <div className="drawer-scrim" onClick={onClose}>
      <div
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={content.title}
        tabIndex={-1}
        ref={panel}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="row">
          <h2>{content.title}</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <p className="muted">Recorded in the ledger, with credentials removed.</p>
        <pre tabIndex={0}>{text}</pre>
        <CopyButton text={text} label="this evidence" />
      </div>
    </div>
  );
}

export function IntegrationHealth({ rows, now }: { rows: IntegrationRow[]; now: number }) {
  return (
    <ul className="integrations">
      {rows.map((row) => (
        <li key={row.name}>
          <span className={`dot dot-${row.state}`} aria-hidden="true" />
          <span className="int-name">{row.name}</span>
          <span className="muted">{row.detail}</span>
          <Time at={row.at} now={now} />
        </li>
      ))}
    </ul>
  );
}

export function TaskTable({ tasks, now }: { tasks: TaskCard[]; now: number }) {
  if (tasks.length === 0) return <p className="empty">No pull requests here.</p>;
  return (
    <div className="scroll">
      <table>
        <caption className="visually-hidden">Discovered pull requests and their state</caption>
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
              <td data-label="Source PR">
                <a href={`#/tasks/${task.id}`}>
                  #{task.pr} {task.title}
                </a>
              </td>
              <td data-label="Failed check">{task.failedChecks.join(", ") || "—"}</td>
              <td data-label="Status">
                <StatusPill status={task.status} />
              </td>
              <td data-label="Attempt">
                {task.attempt} of {task.maxAttempts}
              </td>
              <td data-label="Updated">
                <Time at={task.updatedAt} now={now} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
