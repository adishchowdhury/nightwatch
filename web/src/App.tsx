import { History, ListFilter, Shield, Sunrise, TowerControl } from "lucide-react";
import { useEffect, useState } from "react";
import type { BriefView, PolicyView, ShiftView, TaskView } from "../../src/server/views.ts";
import type { LedgerEvent } from "../../src/storage/store.ts";
import { ModeBadge, Time } from "./components.tsx";
import { Detail } from "./screens/detail.tsx";
import { CommandCenter, RescueDesk } from "./screens/overview.tsx";
import { Brief, Ledger, Policy } from "./screens/reports.tsx";

export interface Data {
  shift: ShiftView;
  task?: TaskView;
  events?: LedgerEvent[];
  brief?: BriefView;
  policy?: PolicyView;
}

const NAV = [
  ["", "Command center", TowerControl],
  ["rescues", "Rescue desk", ListFilter],
  ["ledger", "Recovery ledger", History],
  ["brief", "Morning brief", Sunrise],
  ["policy", "Repository and policy", Shield]
] as const;

export function parseRoute(hash: string): { page: string; id: string } {
  const [page = "", id = ""] = hash.replace(/^#\/?/, "").split("/");
  return { page, id };
}

function Screen({ page, data, now }: { page: string; data: Data; now: number }) {
  if (page === "rescues") return <RescueDesk shift={data.shift} now={now} />;
  if (page === "tasks" && data.task) return <Detail task={data.task} now={now} />;
  if (page === "ledger" && data.events) return <Ledger events={data.events} now={now} />;
  if (page === "brief" && data.brief) return <Brief brief={data.brief} />;
  if (page === "policy" && data.policy) return <Policy view={data.policy} />;
  if (page === "") return <CommandCenter shift={data.shift} now={now} />;
  return <p className="panel empty">Loading…</p>;
}

export interface ShellProps {
  page: string;
  data: Data | null;
  now: number;
  error: string | null;
  observedAt: string | null;
}

export function Shell({ page, data, now, error, observedAt }: ShellProps) {
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <nav aria-label="Main">
        <p className="brand">NIGHTWATCH</p>
        {NAV.map(([path, label, Icon]) => (
          <a key={path} href={`#/${path}`} aria-current={page === path ? "page" : undefined}>
            <Icon size={16} aria-hidden="true" />
            {label}
          </a>
        ))}
        <p className="muted nav-foot">Read-only. Never merges.</p>
      </nav>
      <div className="content">
        <header className="topbar">
          <span>{data?.shift.repo ?? "No repository"}</span>
          <ModeBadge mode={data?.shift.run?.mode} />
          <span className="muted">
            Data read <Time at={observedAt} now={now} />
          </span>
        </header>
        {STATIC_DEMO && (
          <p className="banner verdict-stale" role="note">
            Static demo: a frozen sample shift, published as files. Nothing is running, and no repair here was made by
            Tirion.
          </p>
        )}
        {error && (
          <p className="banner verdict-stale" role="status">
            Cannot reach the console server ({error}). What is shown is the last data read.
          </p>
        )}
        <main id="main">{data ? <Screen page={page} data={data} now={now} /> : <p className="panel empty">Loading…</p>}</main>
      </div>
    </div>
  );
}

/** Vite fills these in at build time; under Node they are simply absent. */
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
/** The static demo serves the same payloads as files, so the paths carry an extension. */
const EXT = env.VITE_API_EXT ?? "";
export const STATIC_DEMO = env.VITE_STATIC_DEMO === "1";

async function read<T>(path: string): Promise<T> {
  const response = await fetch(`/api/v1/${path}${EXT}`);
  if (!response.ok) throw new Error(`${response.status}`);
  return (await response.json()) as T;
}

export async function load(page: string, id: string): Promise<Data> {
  const data: Data = { shift: await read<ShiftView>("shift") };
  if (page === "tasks") data.task = await read<TaskView>(`tasks/${encodeURIComponent(id)}`);
  if (page === "ledger") data.events = (await read<{ events: LedgerEvent[] }>("events")).events;
  if (page === "brief") data.brief = await read<BriefView>("brief");
  if (page === "policy") data.policy = await read<PolicyView>("policy");
  return data;
}

const REFRESH_MS = 5000;

export function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [state, setState] = useState<{ data: Data | null; observedAt: string | null; error: string | null }>({
    data: null,
    observedAt: null,
    error: null
  });
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  useEffect(() => {
    let current = true;
    const refresh = async () => {
      try {
        const data = await load(route.page, route.id);
        if (current) setState({ data, observedAt: new Date().toISOString(), error: null });
      } catch (error) {
        // Keep the last data and say it is old.
        if (current) setState((before) => ({ ...before, error: error instanceof Error ? error.message : "error" }));
      }
      if (current) setNow(Date.now());
    };
    void refresh();
    // Nothing changes in a frozen snapshot, so do not poll it.
    const timer = STATIC_DEMO ? null : setInterval(() => void refresh(), REFRESH_MS);
    return () => {
      current = false;
      if (timer) clearInterval(timer);
    };
  }, [route.page, route.id]);

  return <Shell page={route.page} data={state.data} now={now} error={state.error} observedAt={state.observedAt} />;
}
