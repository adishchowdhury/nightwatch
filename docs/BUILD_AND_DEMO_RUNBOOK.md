# Build, Run, Demo & Submit — Deadline execution playbook
NIGHTWATCH v1.0. Prepared December 22, 2026, India Standard Time.

## 1. Deadline reality
Deadline is Dec 23, 2026, 23:59 IST. The official challenge requires a real uninterrupted unattended shift of at least six hours during the hackathon; responding to an agent or manually controlling it during that window breaks the unattended condition. Do not assume a timer tab, serverless request or laptop that sleeps counts as reliable operation. Aim to begin early enough to finish by midday or early afternoon Dec 23, or sooner. At absolute latest a six-hour shift must start before 17:59 IST on Dec 23 merely to finish by closing; that leaves no upload/recording buffer and is reckless. Set a hard personal stop for feature work and start by approximately 12:00–13:00 IST at the latest if still possible, ideally overnight as soon as core is working. Target >=6h30m. Time-box each step, cut P1 if necessary. A qualifying run and an independent real pull-the-plug demo are separate evidence items.

Because you have limited time, the strongest live product is one verified rescue and one clearly proven recovery, plus a true long-running scan/idle ledger. A complex fleet that never completes the core loop is worse. You can keep building the UI in a different worktree/state once the persistent runner is locked at a known revision. Do not update its package dependencies, state or config while it operates.

## 2. Phase plan / cut lines
| Phase | Target time budget | Exit gate |
|---|---:|---|
| 0. Preflight and accounts | 30–60 min | real Tirion, Omega, GitHub and Sonar capability established |
| 1. Target fixture + baseline CI | 45–90 min | controlled source failure and main green, check identities known |
| 2. Worker vertical slice with persistence | 2–3 hours | one real full rescue or explicit blocker, no unsafe write |
| 3. Run launch | 15–30 min | safe run pinned, logs begin, >=6h30m window |
| 4. While run works, separate UI polish | 2–4 hours | dashboard/detail/ledger/report actual data, state read-only |
| 5. Quality, crash demo, export | 1–2 hours | verified persisted recovery and main gate |
| 6. Recording + submission | 1–2 hours | actual 3-minute video and all submission assets |

These are estimates, not guarantees. If setup takes longer, reduce UI routes and attempt extras; preserve live integration and qualification. If unable to get real verified Sonar PR result, investigate binding and CI; don't fabricate. If long-run cutoff threatened, tell operator immediately. Don't intentionally backdate a log.

## 3. Setup checklist with real tools
On a suitable machine (stable power and network, persistent storage, no sleep). Confirm git auth and Node >=22.18. The official challenge setup lists the following (verify versions, current official docs and platform-specific install):
```sh
node --version
npm --version
git --version
tirion --version
tirion --help
npm i -g @future-agi/omega
omega setup
# Only in a disposable upstream starter or new project if desired:
# omega init my-night-shift
npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory
```
If Tirion missing, official website install or documented OS-specific procedure; Linux/macOS from official source `curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh` only after operator is comfortable with running official installer. On Windows use official PowerShell installer or verified WSL setup. Provider account sign-in, local or compatible model selected deliberately; verify headless test, not just an interactive chat. If locally using Ollama/LM Studio choose a model fitting RAM/VRAM and budget, not an assumed high-performing model. Model cost and quota not promised. Ensure network, timeouts and no approval dialogs that block unattended run.

Create public new app repo (name e.g. nightwatch-agent) and distinct public owned target repo (nightwatch-demo-target), with explicit consent. Import both into SonarQube Cloud; check correct GitHub organization and project binding. Add required scanner token as repository secret (not source). Review official GitHub setup, configure trusted GitHub Actions workflow to build, lint, test, coverage and scan main and PRs. Use actual recommended Sonar action/scanner version and documented inputs, no invented YAML options. Checkout depth needed for scan per official docs. Keep base branch protection using real check names observed in UI; require review as appropriate, disallow bypass if supported, no direct changes by runner. Ensure plan supports candidate PR analysis; run demonstration scan before depending on it. Use actual Sonar project URL + check identity. If automatic analysis and CI analysis conflict, configure according to current Sonar docs rather than mixing stale results.

Create fine-grained GitHub credential limited to target repository needed permissions. Use trusted process for Git push/auth and restrict worker environment. Keep app repository deployment credentials separate. Test actual candidate push triggering workflow in owner-controlled repo; do not assume GITHUB_TOKEN from Actions triggers new workflows. Keep no production repositories accessible. Configure provider credentials using official tools; .env.example only placeholder names.

### 4. Fast prompts for Tirion development phases
Use these after original handoff. Keep transcript/session and commit progress, no fake attribution.

**Prompt A — Proof spine**
Read SRS_ARCHITECTURE and QA_EVIDENCE_SPEC. Inspect actual installed Omega examples and SDK exports, create smallest real scheduled checkpoint workflow with Scout/Repair/Examiner handoffs and durable state, stable operation IDs, one runner and typed events. Implement domain transitions, admission and readiness predicate with unit tests. Add real safe preflight and CLI scripts. Show actual native Omega checkpoint demo. Stop before UI. Never use mock in live. Summarize exact verified imports, test outcomes, and any blockers.

**Prompt B — Real recovery**
Implement GitHub discovery for trusted same-repo PRs, scoped workspaces, actual supervised Tirion headless call and independent measured diff checks. Implement allowlisted local tests, candidate agent branch and companion PR with stable marker, no force push/merge. Confirm real check and Sonar analysis correlation exact candidate SHA. Implement failed/pending/stale/unknown handling; bounded retry if feasible. Persist intents before effects and receipts after, reconciliation on restart. Test ambiguous effects with fakes explicitly labeled. Run a real end-to-end smoke task in owned fixture and capture links and receipts.

**Prompt C — Evidence-first API**
Expose reads of persisted state and real receipts, safe identifiers, pagination, source mode, heartbeat stale states and report. Keep API loopback, no exposed secrets. Optional SSE only if easy. Tests for readiness projection and stale results. Build compact report generator from exact ledger. Add versioned evidence export; redaction and checksums. Make runtime independent from browser. Start real long shift after safe verification and pin code; don't modify active state from UI.

**Prompt D — UI craftsmanship**
Read UI_UX_SPEC in full. Implement original precise midnight console and dawn report, React responsive shell, actual API bindings, rescue desk, signature Proof Rail with attempt and inspectable receipts, detailed diff, actual gate conditions and Recovery Ledger with before/after evidence. Mode and freshness always visible. Empty, loading, blocked, stale and unknown states first-class. No fake metrics, decorative dashboards, false agent animation or dummy buttons. All actions accessible and meaningful. Test at 1440x900, 1280x720, 768x1024 and 390x844. Prioritize functional evidence over unnecessary animations. Keep shared tokens. Show actual screenshots, build and checks.

**Prompt E — Release audit**
Verify actual commands/versions, lint/typecheck/tests/build, passing main Sonar project, target evidence and branch protection, real live shift log >=6h, separate actual restart proof. Do not claim results unless verified. Review public export for secrets and personal paths; README reproducibility and limitations. Generate honest evidence manifest, brief and demo cues only from real logs. Identify missing qualification rather than hiding it.

If Claude reviews, ask it to critique the implementation against specific FR/test IDs and produce a small repair instruction for Tirion, not replace it wholesale.

## 5. Launch run
Implement equivalent scripts with documented flags; command names below are desired, not already working. Confirm preflight before start:
```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run preflight
# Use actual implemented flags; confirm live mode and state directory.
npm run runner -- start --mode live --duration-minutes 390 --state-dir .nightwatch/qualifying
```
Run under stable OS/service manager or tmux with persistent directory, keep stdout and canonical database. Avoid accidental process restarts, automatic development reload, machine sleep, closing actual runner, disk full, network loss. Use a planned finite shift duration with real scheduler, heartbeat and log, no human approval needed for preauthorized candidate proposals. No manual CLI requeue, approval, edit, stop, restart or input during qualification. Passive observation only if permitted by contest; record separate UI evidence without mutating runtime. The worker continuously polls real GitHub and waits for checks; if queue empty, log actual idle/poll outcomes accurately. Do not create fake work to fill time. Pre-approved known source tasks before shift, not manually inserted during shift. Agent may park blocked tasks and continue. Do not answer its requests until qualification ends. Record actual start time IST and UTC in manifest. Avoid collecting competing live state into same dir.

After completion, verify actual end, heartbeat gaps and elapsed duration. Export sanitized evidence from canonical database. If runtime interrupted unintentionally, do not represent it as uninterrupted; launch new qualifying run if time permits and keep truthful historical run.

## 6. Real recovery demonstration
Use a separate state dir `.nightwatch/recovery-demo` and an honest controlled source PR/head not already terminal in this task store, actual runtime path. Set fault-demo hook at an appropriate safe boundary (after native checkpoint and business receipt, before next action or after actual publication intent). Record terminal:
- First runner PID, shift/run ID, task, last confirmed receipt/checkpoint, next pending stage.
- Actual interruption of owned process. Show process no longer active; do not use fake UI toggle.
- Restart command with same directory and same run ID/resume mode. No reset or deleting state. The actual resume tool should load native Omega checkpoint and ledger.
- Show reuse of existing receipts and current candidate branch/PR marker, no duplicate completed side effect. If interrupted mid-effect, show reconciliation or safe retry of incomplete action. Capture evidence IDs. Record actual durations, no invented numbers.
Example conceptual command names:
```sh
npm run runner -- status --state-dir .nightwatch/recovery-demo
# Use OS-appropriate real process kill on verified owned PID; no blanket killall.
npm run runner -- resume --state-dir .nightwatch/recovery-demo
npm run evidence -- --state-dir .nightwatch/recovery-demo
```
No manual kill or restarting the qualification window. Show recovery in UI ledger from actual events. Make the judge able to repeat with trusted fixture, configuration and documented command. If actual hard kill causes corruption or duplication, fix before claiming completion.

## 7. Demo video — precise 2:55 target
Record crisp 1080p screen, app zoom/readability, visible cursor, no credentials/tokens/titles containing private data. The voice-over should say actual observations only. Pre-open GitHub source/candidate, Sonar analysis, main app gate, UI, Tirion development session, Omega terminal restart evidence. Capture a long-run log section without excessive scrolling. Use cuts for wait, disclose cuts where relevant; do not splice unrelated commit statuses as if same attempt.

| Time | Visual | Voiceover (template; replace with actual facts) |
|---|---|---|
| 0:00–0:12 | App command center, actual failed source PR | "Developers often leave a failing pull request at the end of a day. NIGHTWATCH is a recovery engineer that works overnight, but never treats an AI patch as proof." |
| 0:12–0:29 | Real Tirion implementation session + app main Sonar gate | "I built the system with Tirion. Here's the actual development evidence and the real main-branch quality gate." |
| 0:29–0:50 | Source PR failed checks, Sonar original issue/condition, Scout/Scope handoff | "Omega finds a real failed PR, locks the observed head, checks our scope policy and assigns the repair." |
| 0:50–1:15 | actual Tirion worker invocation, real repair diff and tests | "The repair is delegated to Tirion, not another code generator. NIGHTWATCH measures the diff and independently runs approved checks." |
| 1:15–1:39 | candidate PR, exact SHA, Sonar gate and proof capsule | "The candidate is published only to the approved branch. Tests and Sonar analysis are tied to this commit. Red, missing, or stale evidence blocks readiness. Human review remains in GitHub." |
| 1:39–2:12 | real interruption and native checkpoint resume, previous/new process, receipt/branch proof | "Now I stop the worker. The saved Omega checkpoint and operation receipts let it resume the same task. Here is the reconciled effect; the completed work wasn't repeated [only if actually verified]." |
| 2:12–2:30 | real duration log and shift report | "This qualifying shift ran unattended from [time] to [time]. These actual events show scans, work and idle periods." |
| 2:30–2:48 | Morning Brief actual results and unresolved issue, clear links | "The handover tells the developer exactly what to review and what remains blocked, without hiding failures." |
| 2:48–2:55 | NIGHTWATCH, readable repo and key links | "Omega preserves the work. Tirion makes the changes. Sonar verifies the result. You keep control." |

If no verified candidate, honestly show blocked and explain it; do not present hypothetical speech as actual success. If gate feedback retry worked, show receipt for failed analysis and new revision briefly; skip unnecessary UI tours. Demo video <=180s; target 175 seconds, verify exported duration and audio. Titles and subtitles not too small. Avoid spending 30 seconds on app logo.

## 8. README suggested copy (adapt to actual result)
Headline: **NIGHTWATCH — autonomous PR recovery, with proof.**

Problem: When CI or quality checks fail late in the day, minor repairs get deferred. Code agents can help, but unattended changes need durable progress and independent verification.

Solution: NIGHTWATCH is a constrained Omega agent crew that discovers eligible failing PRs, delegates repair to real Tirion, validates scoped changes, publishes candidate PRs, waits for real SonarQube and CI evidence, then produces a reviewable Proof Capsule and honest morning report.

Architecture diagram (from SRS updated to actual code). Include:
- What runs on Omega: verified workflow/checkpoint/worker details and exact cookbook references.
- What Tirion built and how runtime worker is invoked (safe command/no keys).
- How real Sonar/GitHub verdicts correlate to the exact candidate SHA.
- Operator steps, exact env placeholder instructions, setup commands and tested platform.
- Trusted fixture repo and source/candidate URLs, expected checks, no merge/force push.
- Real run evidence path and actual UTC/IST period, distinction crash demo vs qualifying run.
- Recovery reproduction commands and actual result.
- Known limitations and security residuals, e.g. trusted repos only, human review, no general protected production execution, plan limitations.
- Actual screenshots and report. Do not include artificial testimonials, invented usage or time saved.
- Open source license selected knowingly, source attribution and links; no copied proprietary UI/assets.

## 9. Submission checklist
Confirm official contest page latest deadline/rules in START_HERE. Submit actual public repo URL, Sonar main quality gate URL, true long run log file, actual demo <=3 minutes, feedback form. Include target candidate proof and restart test instructions in README. For bonus report include actual report screenshot/brief and link. For social prize post on both X and LinkedIn, identify hackathon and tag official sponsors/organizer; do not claim winner status. Star Omega on GitHub if desired for draw. Verify real links publicly accessible (do not leak credentials), video audio and duration, all logs redacted and correct. Submit early and check confirmation.

### Social draft (replace brackets with measured result)
"Built NIGHTWATCH for Night Shift. A tiny overnight PR recovery crew: Omega preserves task progress, Tirion makes scoped repairs, and SonarQube checks the exact candidate commit. Instead of claiming that AI-written code is automatically safe, each proposed repair has a Proof Capsule with real checks, diffs and recovery evidence. During our [actual duration] unattended run, [actual honest result]. We also recorded a real process interruption and resume test. Human reviewers keep the final decision. [actual repo/demo links] @SonarSource @FutureAGI_ @WeMakeDevs"
For LinkedIn tag actual official company pages and adapt tone. Only mention actual outcomes, not sample or hoped-for success.

### Feedback notes
Write from real use: what Tirion headless permissions/result format accomplished or blocked; clear reproducible issue with version/OS and safe redacted logs. What Omega checkpoint and worker supervision actually preserved, where docs helped, friction with native store, schedule or reconciliation. Identify improvement suggestions. Honest shortcomings beat invented praise.

## 10. Last-minute triage
If time scarce, remove P2 and rich animation, collapse Rescue Desk and detail into a simple dashboard drawer. Keep real proof capsule, ledger and brief. Do not drop core qualification. If candidate PR check cannot be correlated, mark unknown, investigate actual Sonar setup, don't pass based on main. If no provider, set up supported auth/local model and smoke test; never replace Tirion with Claude or simulation. If long run not started on time, acknowledge eligibility issue; cannot repair by editing timestamps. If screenshot UI is incomplete but runner qualifies, use terminal and one clear evidence UI in demo. The goal is a demonstrable product, not every planned screen.
