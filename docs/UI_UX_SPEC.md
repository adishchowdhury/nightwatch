# UI/UX Design Specification
## NIGHTWATCH — Midnight operations, first-light clarity

### 1. Visual thesis
Build a distinctive real-world developer operations product, not a stock admin template and not a science-fiction game screen. The design should feel like a precision instrument: deep blue-black background, controlled contrast, perfectly aligned data, one striking visual metaphor (the Proof Rail), dense but empathetic engineering information. The user should be able to understand the causal chain behind a fix without reading a wall of logs. Do not put gradients on every card, glassmorphism everywhere, generic illustrations, unnecessary background orbs, giant meaningless hero sections, artificial grids or flashy particles. The most important information is actual operational reality. Use original compositional design, icons by Lucide, no copied proprietary interfaces or trademarks presented as product ownership.

Three emotional modes:
- Night: calm dark operational console for ongoing work. Muted surfaces allow only important signals to glow.
- Repair: focused detail, paired evidence/diff and decision rail. Clear causal sequence, red/amber/green are semantic only.
- Dawn: deliberately lighter editorial report, print friendly. Human-readable handover, short findings and honest concerns.

### 2. Design tokens and foundational UI
Implement via shared CSS custom properties and Tailwind theme if used. Colors below are proposed original palette; verify accessibility contrast with actual text, adjust tokens if needed.
```css
:root {
  --canvas: #0B1019;
  --sidebar: #0D1420;
  --surface: #111B2A;
  --surface-raised: #162235;
  --surface-hover: #1A2940;
  --line: #24334A;
  --line-strong: #34475F;
  --text: #EEF3FC;
  --text-secondary: #B3C1D5;
  --text-muted: #94A5BE;
  --blue: #86A0FF;
  --blue-action: #4865D8;
  --cyan: #79DCE8;
  --pass: #62D9A1;
  --warn: #F6C66A;
  --fail: #FF8D98;
  --unknown: #ABB5C8;
  --focus: #A6B9FF;
  --code-bg: #0A111C;
  --dawn-bg: #F3F5FA;
  --dawn-sheet: #FFFFFF;
  --dawn-ink: #152239;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --space-1: 4px; --space-2: 8px; --space-3: 12px;
  --space-4: 16px; --space-5: 20px; --space-6: 24px;
  --space-8: 32px; --space-10: 40px; --space-12: 48px;
}
```
Primary app font: system stack Inter-like (bundle local font if licensing/setup allows, no blocking external font). Use JetBrains Mono or system monospace for IDs, SHA, timestamps and diff only. Page title 26–30px semibold, letter spacing -0.02em; section titles 16–18px; body 14px, line-height 1.5; compact table 13px; micro-label 11–12px with meaningful content and adequate contrast. KPI numeral 28–32px with tabular digits. Input height >=40px, touch 44px. Radius restrained, single 1px border. Shadows subtle on menus, not every panel. Align data tables to 8px rhythm, 24px desktop content gap. Strong contrast for status; never rely on color alone. Text titles in sentence case. Avoid all-uppercase except concise code rail labels.

Semantic statuses:
- Confirmed pass: check-circle green, "Passed" plus source/time.
- Ready: shield-check green, "Ready for review", not "Safe to merge automatically".
- Running: activity/loader blue, subtle only when actual active process.
- Waiting: clock amber, "Awaiting SonarQube".
- Needs review: hand/alert amber, plain reason.
- Failed: x-circle coral, explicit failed result.
- Stale: rotate/clock muted amber, "Stale · head changed", previous evidence still viewable.
- Unknown: help-circle slate, reason; not green.
- Recovered: rotate-ccw cyan, "Resumed at [step]" and receipt link.
- Denied: shield-alert coral/gray, policy rule.
- Sample/replay: fixed visible mode pill with distinct neutral purple/slate border; no live pulsing indicator.

Motion: 120–180ms hover/focus and 200ms panel transitions; number changes only from new data, no fake counting animations. Pulse only when event or heartbeat confirms active process, suppress on reduced motion. Proof Rail may animate progress only on actual transitions; persisted milestones remain static. No fake terminal typing. Skeleton keeps layout stable. Avoid large animation library unless already installed; CSS enough.

### 3. Information architecture and navigation
Desktop app shell: 216–244px left nav, topbar 56–64px, content max width ~1600px, horizontal content padding 24px. Sidebar collapsible only if functional. Mobile <768px menu sheet, not horizontal overflow except diff/tables with deliberate scroll. At desktop >=1280, place main and right inspection panel using grid minmax(0, 3fr) / minmax(300px, 1fr). Tablet 768–1279 uses stacked panels. Persistent topbar contains current repo (actual selection or static if single repo), shift ID short label, mode, last observed heartbeat with tooltip timestamp, safe external GitHub link. No fake user avatar/profile menu or notifications if not implemented.

Nav icons + labels:
1. Command Center (`/shift/:id`, home/dashboard)
2. Rescue Desk (`/shift/:id/rescues`, list-filter)
3. Recovery Ledger (`/shift/:id/ledger`, history)
4. Morning Brief (`/shift/:id/brief`, sunrise)
5. Repositories & Policy (`/settings`, shield)
Footer: version/real mode, docs or external repo link. On initial launch if no shift: dedicated onboarding root with preflight panel and CLI instructions. If shift exists route to latest configured mode shift; switching between live/replay/sample explicit and labeled. Do not send sample route to live API or blend events.

### 4. Screen A — Command Center (primary demo entry)
Purpose: answer "Is the shift healthy, what is happening, and what can I trust?"

Top page header:
- Eyebrow only if meaningful: current shift actual date or shift ID.
- Title "Night watch" or "Shift command center".
- Right actions "View morning brief" and "Refresh" (functional). If operator start configured via CLI only, provide "Copy start command" with safe placeholders; don't render inert Start Shift button.
- Compact runtime strip: LIVE/REPLAY/SAMPLE, runner observed status, last heartbeat, observed duration, next scheduled poll if actual known, external integration degraded badge if relevant. When offline, visible explanation rather than green dot.

KPI strip four compact cards:
1. Eligible rescues (count and discovered denominator)
2. Ready for review (count, current valid only)
3. Blocked / needs human (count, no cherry-picking)
4. Shift observed runtime (actual start/end or now with last heartbeat gap; not fake progress bar)
Each card links to filtered Rescue Desk. Metrics unavailable show em dash with reason, zero only valid zero. Don't show fabricated "hours saved". Any optional streak includes denominator/time window. No pie charts with redundant data.

Main signature: **Proof Rail** for a selected active or most recent task; row of semantic nodes:
```text
  DETECT — SCOPE — TIRION — LOCAL TEST — CANDIDATE — SONAR — REVIEW
    ✓        ✓       ●          ○            ○         ○        ○
```
Use grid aligned connectors, compact icons and label plus status; keyboard focus each step button opens evidence inspector. At narrow widths vertical rail. Active node border blue only actual state. Checkpoint indicator shown under node if actual stored receipt. If gate fails path loops visibly back to Repair with "Attempt 2 / 2" only if actual retry; do not invent infinite loop. Bottom summary: source PR title, repo#number, source/candidate SHA, risk, attempt, exact latest status with reason. Primary link "Inspect proof capsule". Empty state "No eligible PRs found" with last scanned and configuration link. Loading skeleton, stale state retains last known info and labels.

Below rail two panels:
- **Rescue queue** small table: Source PR, failure, stage, risk, last update, action. 5 recent rows, click opens route with keyboard support; status label plus icon; full queue link.
- **Agent activity** stack of live actual role rows: Scout, Scope, Repair/Tirion, Examiner, Custodian, Scribe. Each displays role, last event summary, status and timestamp; not cartoon agent cards. If roles implemented deterministically, label "Workflow step" rather than fake LLM agent.
Right inspector (if space): last genuine events chronological with concise "Observed Sonar gate", "Checkpoint stored", "Worker started", with event kind/time. At most recent 6, link full ledger. Integration health panel: actual GitHub/Tirion/Omega/Sonar preflight rows, source timestamp; logos not needed. Optional clean small stacked horizontal bar for task state proportions only if nonzero denominator; no decorative metrics.

### 5. Screen B — Rescue Desk
Purpose: operational inbox for all discovered/eligible/denied tasks, not a list of imaginary incidents.
Header "Rescue desk", subtitle show actual tasks and mode. Toolbar:
- Search by source PR number/title or SHA (local current result or server search documented).
- Segmented tab "All / In progress / Ready / Needs human / Failed" counts only when known; URL query state filter.
- Sort: most recent, risk, oldest waiting (functioning).
- Optional repo selector only if multi-repo supported.
Large table with column headers, row selection, pagination/cursor:
Source PR icon and title, repo/name# number; Detected reason (first evidence title, not invented diagnosis); Stage with mini progress dots; Attempts N/max; Risk reason; Latest update; Verdict; link chevron. Use row action menu only for actual actions. Clicking row opens detail; external source links distinct and open trusted hosts. Use title tooltip and line clamps. Sticky table header; mobile use card row with title/verdict then metadata. Escape filter clear, accessible controls, visible empty results with reset. Error includes retry; no "0 tasks" on failed API. Blocked task remains discoverable and shows reason badge. Candidate from own branch excluded from rediscovery, not listed as source task.

### 6. Screen C — Rescue Detail / Proof Capsule (signature product experience)
Route `/tasks/:id`; page breadcrumbs "Rescue desk / #42". Title from actual source. Below metadata: source PR, base/source SHA, candidate (if exists), latest observation time, policy version, risk reason, current state. Right CTA "Open candidate on GitHub" only when real link, "Copy capsule ID" and optionally export. No merge button.

Layout:
- Full-width Proof Rail (same component), settled nodes show receipt links. Banner at top based on verdict. Passed example "Ready for review — all required checks verified for [short SHA]" only when predicate true. Stale example "Previous evidence belongs to an older commit. Revalidation required." Unknown example "Sonar verdict not yet tied to this revision." For sample examples show SAMPLE throughout.
- Attempt selector (1, 2...) shows actual persisted attempts, timestamp, verdict, current/historical flag. Selecting historical must not overwrite current readiness banner; label "Historical attempt" in panel. Candidate initial and latest SHA visible.

Tabs or split panes:
**Overview** shows 3 stacked stages:
1. Original failure: check name/conclusion and evidence snippet, observed time, source SHA and link; Sonar rule/condition if actually available.
2. Tirion repair: worker status, version/session ref, objective, actual duration, files/additions/deletions, diff hash; model final summary in subordinate "Worker's explanation (not independent verification)". Raw transcript sanitized and bounded behind disclosure.
3. Verification: local tests, lint, typecheck rows with pass/fail/unknown, command allowlist name, exit code/duration, artifact and tested tree SHA. Remote CI list with trusted publisher/name and actual check URL. Sonar verdict card with PR/project key, analysis ID if available, SHA correlation description, source link, observed timestamp. Conditions display actual threshold and measured value, direction and outcome; if no measured values, show "Condition values not exposed by API" and link. Use metrics table rather than radar.
**Diff** shows file explorer with changed paths and line counts; split or unified code review using monospace, verified real patch text, green/red backgrounds with minus/plus markers; file row indicates path allowed/denied. Context collapse, line numbers, keyboard scrolling, copy diff if available. Repair-only diff explicitly differentiated from full candidate PR diff; never imply original PR author changes were NIGHTWATCH's. If diff inaccessible/too large, show safe truncated count and source link. Do not render HTML from untrusted source.
**Evidence** lists receipts as horizontally aligned key/value groups: identity, worker, local gate, candidate publication, remote check, Sonar result, policy decision and checkpoint. Each can open a right drawer with ID, SHA, source, timestamp, sanitized JSON, copy. Label hashes, not cryptographic guarantee. Use real version and mode.
**Timeline** chronological event list filtered to task and attempt. Show actor name + operation, checkpoint and resume tags, duration where measured. Failure shows retry decision. Node grouping compact, no fabricated timestamps.

Strong visual: **Capsule header** with an original geometric shield/stack icon, exact verdict, content hash truncated and copy, small evidence completeness indicators. It is not a decorative seal; display missing checks explicitly. One "Why this verdict?" expandable reason list computed by domain readiness; no AI speculation. Use clear text "Approval happens in GitHub. A passing gate does not prove absence of bugs."

### 7. Screen D — Recovery Ledger
This sells Omega. Route `/shift/:id/ledger`. Display a horizontal time range if actual events exist; simple scrub or list filter. Header with real events count, mode, last checkpoint and actual recovery count. Filter by category (discovery, handoff, checkpoint, worker, verification, publication, restart, warning), task, agent, severity, time. Search event ID/summary. Sort chronological toggle; preserve order seq when timestamps tie. Paginate/virtualize if >1000. Compact data timeline with left time and icon, center summary plus detail, right evidence/checkpoint ID. Expand event with old/new state, receipt links, operation key, mode, and sanitized payload. Use explicit "No recovery events recorded" if no real recovery.

**Recovery comparison panel** appears only when a restart is observed:
- Before: run ID, previous process ID if captured, last completed checkpoint/step, persisted completed operations count.
- Interruption: observed gap or explicit fault-injection event, time, incomplete operation; distinguish deliberate separate demonstration vs qualifying shift.
- After: new process ID, unchanged run ID, resumed step, reconciled remote effects, duplicated completed operations count measured (or unknown if unverified).
- Link proof, show actual unchanged branch/PR and receipt IDs. No invented elapsed recovery time. "No completed work replayed" only if measured for covered steps.
Do not create a kill button that merely pauses animations. Real hard kill is CLI/operator demonstration in separate run, with actual process stop. If optional controls exist, label stop graceful and require confirmation outside qualifying run; don't serve arbitrary process kill over HTTP.

### 8. Screen E — Morning Brief (bonus target)
The sidebar remains dark, content switches to accessible light report surface within app or print page. Title "Good morning. Here’s what NIGHTWATCH found." Subheader exact run period, mode, report generatedAt, event cutoff and repo. Show observed runtime and whether run qualification evidence is complete (do not assert it solely based on runtime). Four numeric highlights: checked, verified, escalated, recovery events; counts from report data. One-sentence useful honest summary, e.g. "Two candidates are ready for review; one could not be safely repaired because it touched restricted paths" only if actual counts.

Layout report:
- Action inbox first ("Review these next") priority order from deterministic function; actual PR links, what changed, gate/status, owner action and evidence link.
- "What changed" list of verified candidates with before evidence, repair summary and after verification; include check/candidate links.
- "What we didn't fix" visible not collapsed; maybe restricted paths, provider timeout, exhausted retries or stale source. Each reason + next safe action. If none say none observed.
- "How the shift held up" actual start/end, tasks/attempts, heartbeat gaps, recovery events and absence of duplicates only if supported. Do not claim a crash in qualifying run if from separate demonstration; optional separate link labeled "Recovery test".
- "The fine print" data freshness, active policy, model costs if known (otherwise unavailable), scanner limits and human review requirement.
- Footer "Generated from event sequence [range]" plus real manifest/capsule references. Print stylesheet hides nav, dark background, unneeded controls. Print page breaks avoid breaking table rows. Copy Markdown and download report only if implemented. Optional webhook send requests explicit operator setup; do not render fake send success. Report should fit a short morning read; no long agent prose. Human warmth through copy: one subtle honest line e.g. "The coffee is for you; the retries were ours." Use only if no incident seriousness warrants more formal language, no repeating.

### 9. Screen F — Repositories & Policy / Preflight
Configuration facts are sensitive. Display configured repo and Sonar project, mode, current capabilities, last preflight. Preflight rows feature service, observed status, evidence link, actual version, action guidance and checkedAt. Tests include credentials present (never show values), GitHub canonical repo, allowed branch, CI check identity, Sonar candidate analysis capability, protection, Tirion worker smoke check, Omega persistent store, directory writable, expected policy version. Do not label syntactic env existence as authenticated health. Show "Configured, not verified" distinct from ready. Pending or missing capabilities block live writes. The UI does not set secrets; direct to environment/config and documented safe commands. Config edit controls only if backend validation and audit actually implemented; otherwise read-only summary with copy template.

Policy panel in two columns: permitted (read repository checks, scoped repair, agent-owned candidate PR) / forbidden (main push, merge, fork, workflows, auth/infra, test weakening). Numeric limits attempts, files, lines, poll interval. Active policy snapshot immutable during run; changes apply next shift and require preflight. Display security residual limitations, e.g. "Only controlled repositories; arbitrary repo execution not supported." Button "Copy preflight command" actual string, no tokens. Empty/onboarding: checklist with real status and ordered steps, actual blockers. If sample mode allowed, explicit "Explore sample data" route; never implies integration ready.

### 10. Component inventory and props contracts
Use a consistent component library, not one-off variants for every screen. Suggested TS product components:

| Component | Props/contract | States/behavior |
|---|---|---|
| AppShell | current route, mode, shift, children | accessible nav/skip link, active route, mode always visible |
| ModeBadge | mode, capturedAt | LIVE from actual config, SAMPLE/REPLAY unambiguous |
| RuntimeBadge | state, heartbeatAt, threshold | stale/offline/degraded/running/idle, no invented status |
| StatusPill | enum, text, source/time optional | icon + text, semantic colors, dark/light variants |
| MetricTile | label, value nullable, denominator, href | unavailable, true zero, loading, clickable only if href |
| ProofRail | steps[], currentAttempt, selected, onSelect | persisted/active/blocked/waiting/retry/stale, keyboard, vertical |
| RailNode | step, status, evidenceIds | accessible button only if inspectable |
| TaskRow | task summary, link | source link distinct, focus, mobile layout |
| FilterBar | filters, callbacks, counts | controlled URL state, reset, no inert filters |
| AttemptSelector | attempts, selected, currentId | distinguish latest vs historical |
| CapsuleVerdict | verdict, reasons, sha, mode | unknown/pass/stale/fail, exact reasons |
| ConditionTable | conditions | actual measured/threshold values, no missing-as-zero |
| CheckReceipt | provider, name, sha, status, observedAt, URL | live evidence, pending, stale, unknown |
| ShaChip | fullSHA, href, copy, stale | truncated display, full access/copy, not password-like |
| EvidenceDrawer | receipt, onClose | focus trap, escape, keyboard, sanitized JSON |
| DiffViewer | files, patch, truncated | add/remove/context marks, scroll, empty, no HTML injection |
| EventTimeline | events, select, pagination | seq ordering, no duplicate render, no event spoof |
| RecoveryCard | before/after receipt data | only observed recovery; partial evidence unknown |
| PreflightRow | component, health, checkedAt, nextStep | configured/not verified/failed |
| PolicySummary | immutable policy | allow/deny limits, version |
| EmptyState | title, description/action optional | concise useful next step |
| StaleBanner | observedAt, error, retry | preserves data label, no deceptive green |
| ReportHeader | shift & report meta | print/screen, mode |
| ReportActionItem | task, nextAction, source link | human decision / verified result |
| CopyButton | text, label | clipboard success/fail actual feedback |
| ExternalLink | validated URL, label | trusted protocol/host, rel protection |
| ErrorBoundary | error, fallback retry | no stack/secret in prod |
| Skeleton | type/size | layout match, aria-busy; no fake data |
| Toast | actual operation outcome | concise, accessible live status, no fake successes |

### 11. Interaction details and accessibility
Select a task from queue -> open detail with URL stable. Back preserves filters and selected run. Drill-down evidence drawer uses focus restoration and escape. Tab navigation visible focus. Tooltips supplement not replace required labels. Button labels state action ("Open candidate on GitHub" not "Go"). External links use HTTPS approved provider hosts; untrusted PR titles rendered text, not auto HTML. Clipboard only actual safe text. Time formatting: UI local timezone and UTC timestamp on detail; no fake clock. Reconnect user notification subtle "Connection lost; last observed 02:14:09" and restore when data arrives. On mode change show mode clearly, avoid data mix. User cannot accidentally overwrite live state from local sample. Disable stop/retry in read-only/replay and explain. Loading never slides fictional status into real. Error recovery allows retry without repeating writes.

Accessibility checks: text contrast, status icon + text, aria-current nav, landmarks (header/nav/main), table scope and captions, keyboard filter, dialogs focus trap, accessible chart summary, 200% zoom, mobile portrait viewport, reduce motion. Use code line numbers hidden from screen readers if duplicative. Keep critical evidence visible in print and screen. Maintain sticky sidebars without trapping scroll. Use horizontal scroll only for diff/large tables with affordance.

### 12. Design deliverable criteria
Manually inspect 1440x900, 1280x720, 768x1024 and 390x844. Check long PR titles, long repo names, zero tasks, 100 tasks, error state, missing Sonar values, stale SHA, real gate failure, recovered event, multi-attempt, unknown version, no candidate, print page. Verify all primary buttons, browser back, filtering, links, keyboard, no clipping/floating elements, no generic placeholder. No need for marketing landing page; if built, keep a one-screen minimal landing showing product promise, actual demo evidence and setup links, no fake customer logos or testimonials. A static hosted screenshot/replay is NOT runtime.
