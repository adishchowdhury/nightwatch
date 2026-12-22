# Product Requirements Document
## NIGHTWATCH · v1.0

### 1. Executive summary
**Category:** autonomous developer infrastructure / pull-request reliability.
**Product statement:** a bounded overnight team that converts eligible failed pull requests into safe, independently verified repair proposals or clear escalations, documenting every step.
**Positioning:** code agents promise speed; NIGHTWATCH provisions the evidence and fault tolerance needed to let them work unattended. It is a recovery engineer, not a merge bot. Its core outcome is a decision-ready repair, not a volume of commits.

Modern teams often leave partially completed PRs with CI failures or newly introduced quality regressions. The developer must revisit contexts, inspect long logs, fix small problems, trigger scans again and wait for checks. Work can be delayed across time zones. A naive autonomous agent can magnify the problem: it may rewrite code excessively, alter tests, declare unsupported success or duplicate side effects after a crash. NIGHTWATCH addresses this by coordinating specialists, separating authorship from verification, strictly limiting write privileges and representing every accepted result with durable evidence.

### 2. Market fit and jobs to be done
Primary persona **platform engineer**: responsible for the reliability of CI and protection policies, expects auditable recovery, no main-branch bypass and safe asynchronous work. Secondary persona **application developer**: opens PR before signing off; wants a small reviewable repair with context rather than an AI essay. Third persona **engineering lead**: wants morning triage, a clear queue of verified versus blocked changes and transparent time/usage. The hackathon judge acts as a skeptical first-time operator: should understand the product value in 15 seconds, inspect truthful integration evidence in 60 seconds and reproduce a restart.

Jobs:
- When I leave a failing PR overnight, identify recoverable failure and propose a scoped repair while I am away.
- When an agent changes code, give me objective test and static-analysis receipts for the exact revision so I know what to review.
- When an agent process stops unexpectedly, continue pending tasks without duplicate commits or pull requests.
- When I wake up, tell me what actually happened, what remains blocked and where to click; retain a full audit trail if desired.
- When the system is not safely configured, tell me why rather than pretending everything is online.

### 3. Scope decision and alternatives
Score fit and build risk are qualitative judgments. PR recovery places Sonar results inside the business workflow naturally, has reusable check evidence, requires exact revision semantics and provides a compelling crash demonstration. Tech debt night crew is highly aligned but old issue resolution can be difficult to establish from PR new-code analysis. Dependency watch has lockfile, compatibility and supply-chain risks. Flaky test hunting needs enough repeated runs to distinguish randomness and may tempt a superficial demo. Incident repair is useful but overlaps too much with incident response tooling and requires log-to-code reasoning beyond the deadline. Generic issue triage and docs drift may not require a strong Sonar gate for each action. PR recovery offers the clearest feedback loop with feasible proof.

**P0 focus:** same-repository owner-controlled trusted TypeScript demo; one bounded failure class combining deterministic unit-test failure and new-code quality feedback. One shift, one operator, one active repair at a time, multiple real scans and tasks over time. Preserve a truthful product even when no repair is accepted.
**P1:** measured feedback retry, richer report, polished diff and timeline, second real repair scenario, configurable low-risk rules, actual optional Webhook report.
**P2 only if time permits:** multi-repo reading, additional failure types, read-only hosted evidence playback, export enhancements, CI integration metrics.
**Explicit non-goals:** automatic production deploy; autonomous merges; modifying arbitrary untrusted projects; fork PR execution; continuous vulnerability auto-remediation; code generation outside Tirion; agent chats; enterprise access control; billing; project management suite; fabricated night timelines. No need for mobile-only operation.

### 4. North-star experience
The user sees an evening setup screen: the repo is connected, protection and provider preflight are validated; the UI asks about permitted branch namespace and repair limits. A trusted developer-owned PR fails. They start the shift once and stop interacting. NIGHTWATCH discovers it; a task enters the Rescue Desk. Its proof rail advances from observation to scope admission, Tirion work, local checks, candidate branch and independent gate. The gate might fail; the interface attaches findings and retry count, returns to the worker. A passing candidate is marked "Ready for review", with links to exact SHA and GitHub check. The original PR remains unchanged, candidate is separate, reviewer chooses what to merge. If nothing safe can be done the task ends with a clear escalated reason and evidence. At morning a report summarizes real results. The user can inspect the corresponding task timeline without needing to read raw terminal logs.

### 5. Terminology
- **Shift:** start/end timestamps, enabled repo/policy snapshot, mode and stable run ID, real unattended execution window.
- **Source PR:** existing failing change observed at a fixed head/base; immutable snapshot within a task.
- **Task:** unit of scoped recovery associated with observed PR head.
- **Attempt:** one Tirion invocation plus policy, test and verification chain; a failure can create a new attempt with its own result.
- **Candidate:** agent-owned branch/PR and exact commit SHA containing source changes plus proposed repair. It is not the original PR.
- **Proof Capsule:** immutable evidence view for attempt/candidate, including both successes and failures, with final readiness derived by deterministic rules. It is not a cryptographic attestation of correctness unless actual signatures added; hashes support integrity checks, not guarantees of provenance.
- **Recovery receipt:** link between persisted pre-crash step and post-restart event, identifying reused completed outcomes and reconciled in-flight effects.
- **Shift Brief:** actionable report with observations, verified proposals, unresolved items and user actions.
- **Live:** upstream real data and actual execution enabled with verified capability. **Replay:** actual captured historical sanitized evidence, timestamped; no live writes. **Sample:** clearly fictional UI/test fixtures.

### 6. Functional requirements and user stories
Each requirement below references P0, P1 or P2. A P0 must have working success, failure and empty states; a criterion must be observable without interpreting the model's unstructured claims.

| ID | Priority | Requirement | Acceptance |
|---|---|---|---|
| FR-01 | P0 | Repository onboarding and allowlist | Operator config chooses exact owner/repo ID, approved agent namespace, explicit publication permission; invalid repository blocks shift. |
| FR-02 | P0 | Preflight | Show actual GitHub access, Sonar project binding, candidate analysis readiness, branch protection, Tirion version/model/permissions smoke check, Omega checkpoint directory, disk and policy status. Probe failures visible; live writes disabled until critical checks pass. |
| FR-03 | P0 | Shift lifecycle | Start once via CLI (UI command optional). Store run settings and UTC start. Dashboard shows active/idle/degraded/stopping/completed from real persisted heartbeats; elapsed time computed from timestamps. |
| FR-04 | P0 | Discovery | Poll actual GitHub PR list and check results with bounded rate; identify failed eligible PR; persist head/base, check IDs/links and Sonar evidence. Closed, fork, repeated, own candidate and out-of-policy PRs ignored or logged. |
| FR-05 | P0 | Triage | Assign structured reason class, evidence references, allowed paths, risk category, repair objective, policy decision and confidence explanation; no model-only admission. |
| FR-06 | P0 | Durable dispatch | Omega agents hand off typed task inputs; checkpoint each defined step, store stable IDs and ledger events. Dashboard shows actual handoff and last persisted step. |
| FR-07 | P0 | Tirion repair | Run actual worker in controlled workspace; capture command version, session/result (if available), bounded stderr/stdout digest, outcome, duration and diff. Errors cannot be represented as completed repair. |
| FR-08 | P0 | Patch admission | Deny unauthorized, sensitive, oversized, symlink or suspicious edits; compare exact pre/post files, verify no suppression or test deletion. No candidate publish on violation. |
| FR-09 | P0 | Local verification | Run preapproved commands with timeout and no arbitrary script from PR body. Capture test/lint/typecheck receipts. Separate not-run, failed, timeout and passed. |
| FR-10 | P0 | Companion PR | Safely publish authorized deterministic candidate branch to owner-controlled repo; create/reuse candidate PR, link source, exact candidate SHA, policy ID and baseline. No broad repo or original PR writes. |
| FR-11 | P0 | Gate verification | Resolve candidate PR head, actual GitHub CI and Sonar check for same revision, upstream Sonar analysis/conditions. Pending, failed, stale and unknown block readiness. |
| FR-12 | P0 | Review | Show capsule, repair diff, full candidate link, test/gate evidence, why safe; human reviews/merges on GitHub under required checks. UI does not offer a merge action. |
| FR-13 | P1 | Bounded feedback loop | On real failed local or remote result, re-enter Tirion with sanitized failure evidence; no more than configured attempts, never retry policy deny or unauthorized scope. |
| FR-14 | P0 | Crash/restart | Restart same state/run ID; do not reexecute successfully receipted steps; reconcile branch/PR by stable markers; ambiguous effects never blindly repeated. |
| FR-15 | P0 | Task deduplication | Unique repository ID, source PR and head SHA; new head invalidates prior readiness, terminal failed task not endlessly requeued; expired leases reconciled. |
| FR-16 | P0 | Shift logging | Persist real timestamped structured events and readable log; retain polling and useful idle heartbeats; no fake work or simulated results in live logs. |
| FR-17 | P0 | View ledger | Filter task/agent/time/kind, show true checkpoint IDs, attempt numbers, elapsed/restart evidence; event detail provides stable references and sanitized raw JSON. |
| FR-18 | P0 | Morning brief | Report verified proposals, blocked reasons, tests, Sonar and source/candidate links, real runtime and observed crashes. Unknown cost or unavailable data marked as such. |
| FR-19 | P0 | Mode integrity | Visible LIVE/REPLAY/SAMPLE and source timestamp on every surface. No writes in replay/sample; no qualification based on sample. |
| FR-20 | P0 | Shutdown | Graceful stop by CLI intent: finish safe checkpoint, release lease; hard kill demonstration separate. Preserve pending work and no unsafe partial publication. |
| FR-21 | P1 | Report export | Export printable HTML/Markdown/JSON evidence manifest; optional webhook only with documented secret and retry behavior; all data redacted. |
| FR-22 | P1 | Operator retry | In non-qualifying sessions explicitly requeue with new attempt or schedule from fresh head after resolved blocker. Audit action; do not mutate old capsule. |
| FR-23 | P1 | Live progress | SSE if time; otherwise actual polling and last updated indicator. Reconnect without duplicated timeline rows; event cursor. |
| FR-24 | P2 | Evidence playback | Read-only actual sanitized historical evidence; label source run, immutable time and mode, timeline scrub via event cursor. No fake live automation. |

### 7. Safety policy as product UX
The user should never have to guess what NIGHTWATCH can modify. Show a short policy summary: exact repo, agent branch prefix, supported file paths, max changed files/lines, retry budget, excluded security-sensitive paths, no merge permission and required status checks. A policy detail page groups read access, write authority and enforced limits. A risk decision should include plain language reasons and references, e.g. "Change includes CI configuration; policy prohibits editing workflow files." The operator can inspect what was attempted; don't expose sensitive diff to a public replay. Failures are a mark of responsible autonomy, not a UX dead end.

Risk bands are deterministic: eligible scope, restricted/manual review, denied. Agent risk estimates assist triage but never override deterministic scope. A high-risk issue can still be identified and summarized without modifying it. Source code is considered potentially hostile input. Scope to owned, reviewed fixture repositories when isolation is limited. Human approval to publish is explicitly provided before shift at configuration; review of code after verification occurs via protected GitHub PR. No live operator action during qualifying period.

### 8. Success metrics
Use actual measured values only. KPI definitions:
- Eligible tasks observed: unique admitted source-head tasks in interval; show excluded count separately.
- Verified candidates: unique tasks whose current final candidate satisfies exact-commit readiness; if invalidated later, move state and retain historic event.
- Verified rate = verified eligible tasks / eligible attempted tasks, with denominator; not assumed improvement.
- Median recovery duration: from first detected event to current ready event for completed tasks, show sample count; no data if zero.
- Gate attempts: actual unique completed Sonar analysis/check results; pending scans separate.
- Repair attempts: Tirion worker invocations with persisted intent; distinguish resumed from new invocation.
- Avoided duplicate effects: confirmed reconciled previously completed effects or prevented duplicate attempts, count using specific receipt references; do not manufacture counter estimates.
- Runtime: observed shift wall-clock plus heartbeat gaps; no "unattended" assertion without operator evidence/log and timestamps. Qualifying run >=6 uninterrupted hours; target 6h30m+.
- Cost: provider reported cost where available, otherwise unknown; estimates labeled and not a billing claim.
- User action count: genuine operator commands, excluding passive UI reads. Report no interaction only when supported by record and run method.

Time saved is optional, based on a transparent hypothetical baseline or actual measured process; never equate agent elapsed minutes to human saved minutes by default.

### 9. Feature sequencing and definition of success
Deliver P0 with minimal dashboard, the real loop and qualification artifacts. The standout feature demo is Proof Capsule plus recovery receipts. Rich layout and P1 retry are secondary but highly valuable if real. Real tests and gate evidence have priority over animations. First implementation should not include arbitrary website landing page; a concise product overview is optional for README/portfolio only.
At submission, evidence should include canonical project Sonar main scan, real candidate check and gate, Tirion session/command snippets, Omega agents and checkpoints, honest uninterrupted run log, separate kill/restart recording, actual report and limitations. A failed candidate is acceptable and valuable when gate stops it; existence of a working verified candidate makes a stronger demonstration. Scoring is decided by judges, not by the product.

### 10. Constraints and risks
- The external API capability, plan, permissions and check naming may differ. Preflight and document. Avoid depending on a custom gate or premium tier; use available default gate and legitimate issues/test failures. Set up Sonar project with CI PR analysis and default-branch scan; confirm support before relying on it.
- Live model provider quota or headless permission may fail. Confirm model, restrict network, cap attempts/time and don't silently switch to fake worker.
- Real Sonar analysis is asynchronous. Wait appropriately and retain unknown evidence; never poll indefinitely or rely on a stale global scan.
- The irreversible deadline demands starting the real unattended run before visual polish. The runner should not be hot-reloaded while collecting qualification evidence.
- Default deployment is a local persistent worker. No free serverless process should be trusted to run six hours. If hosted, use a real durable process and persistent disk, not merely a static site.
- Real security and quality are not guaranteed by a green scanner. Clearly state that automated checks are limited, reviewed code still requires developer judgment, and release safety needs independent policy.
