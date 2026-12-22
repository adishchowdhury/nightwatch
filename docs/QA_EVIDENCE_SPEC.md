# QA, Testing & Judging Evidence
NIGHTWATCH v1.0 · no success claim without the corresponding real artifact

## 1. Acceptance strategy
Test the decision boundary, effects and recovery first, UI second. Real integrations need actual smoke checks and a live pass; deterministic integration tests prove failure cases but do not replace live evidence. Distinguish tests against fakes (unit, simulation) from integration against real configured providers. Document actual command, version, date, output, exit status. No report of "100% passing" if suite was not run. Do not customize scanner rules to hide legitimate problems or delete failing tests. Make meaningful app code and fixtures. No backdated timestamps, fake log entries, simulated recovery masquerading as live, copied check IDs, or fabricated API snapshots.

### 2. Test matrix
IDs reference PRD/architecture. Mark every case PASS/FAIL/SKIPPED/NOT RUN with reasons, actual artifact pointers. Highest priority tests are P0.
| ID | Test | Expected observable result |
|---|---|---|
| U01 | deterministic task key same repo/pr/head | same ID; different head distinct |
| U02 | source same repo but closed/fork/agent-owned branch | denied/ignored reason, no worker call |
| U03 | allowlisted branch/repo, normal scope | admitted with reasons and policy version |
| U04 | workflow/config/secret/auth/infra path change | deny patch absolutely |
| U05 | symlink, suspicious path, submodule/binary | deny, no unsafe traversal |
| U06 | exceed max change files/lines | blocked, diff receipt retained safely |
| U07 | deleted/skipped test or suppression | deny, never ready |
| U08 | local test failure vs timeout | statuses distinct, no publishing on fail |
| U09 | actual expected required check success on old commit | STALE/UNKNOWN, not ready |
| U10 | missing Sonar verdict, null, unrecognized status | UNKNOWN, not pass |
| U11 | candidate check publisher/context mismatch | blocked |
| U12 | Sonar failure exact candidate | failed verdict + reason/condition |
| U13 | all matching correct evidence fresh | ready for review only |
| U14 | source or base moved during repair | stale and stop publication/revalidate |
| U15 | retry cap crossed | exhausted, no infinite model invocation |
| U16 | Model output missing schema/invalid refs | not admitted; bounded handling |
| U17 | malicious PR text attempts instructions or shell args | remains data, no arbitrary tool escalation |
| U18 | log secret redaction | tokens/headers removed, safe audit result |
| U19 | invalid transition | reject and ledger retains unchanged true state |
| U20 | report with missing metrics | unavailable, counts accurate, no NaN |
| I01 | real installed Omega checkpoint smoke workflow | verified actual checkpoint persists/resumes |
| I02 | real Tirion harmless fixture edit | actual process receipt, diff measured |
| I03 | GitHub preflight actual target repo/check reads | canonical repo ID, check identity and URL |
| I04 | target real candidate Sonar PR analysis | project/PR context and SHA-linked evidence |
| I05 | full deterministic replay with test adapters | explicit SAMPLE, expected state, no remote write |
| I06 | live start absent credentials | fail closed, informative blockers |
| I07 | no tasks available poll | heartbeat + actual scan, no model call |
| I08 | expired lease owned by still-running process | second runner does not seize |
| I09 | persisted intent and no receipt, remote branch exists exact SHA | reconcile, no duplicate push |
| I10 | ambiguous PR create response, marker exists | reuse one PR |
| I11 | branch remote divergent | blocked, no force push |
| I12 | network 429/5xx | bounded backoff, degraded, no blind retries |
| I13 | analysis delayed, pending timeout | waiting then unknown/blocked |
| I14 | scanner API returns unrelated main result | no pass for candidate |
| I15 | Tirion fails permission / process timeout | real failure, safe park |
| I16 | crash after worker receipt, before checkpoint advances | reuse receipt, no completed work replay |
| I17 | crash during worker, incomplete diff | safely inspect/quarantine, resume incomplete action or park |
| I18 | crash after push before local receipt | reconcile branch commit; one branch |
| I19 | crash after PR create before receipt | reconcile marker/head; one candidate |
| I20 | crash during Sonar wait | resume polling existing analysis/check; no new patch required |
| I21 | three repeated discovery cycles | one task per source SHA, no own candidate loop |
| E01 | live real repair path | actual Tirion authored diff; real checks, exact candidate gate |
| E02 | real failing gate path | actual source or candidate failure captured, readiness blocked |
| E03 | unauthorized update | no remote write, policy decision visible |
| E04 | uninterrupted >=6h live run | real start/end, events/heartbeats, no operator input |
| E05 | separate actual kill/restart | same run ID, new process, stored step/receipt, no duplicate completed effects |
| E06 | protected base | required CI and Sonar check, manual review/no merge endpoint |
| E07 | main app Sonar scan | real passing main quality gate and public link |
| E08 | UI path from dashboard to capsule and evidence | all links work, source labels, no fake data |
| E09 | browser offline/server error | last observations stale, no fake current green |
| E10 | keyboard and mobile/tablet | all essential actions reachable; no clipping |
| E11 | report print/export | factual count and source link, missing/failed included |
| E12 | screen recording under 3min | shows actual Tirion build, live flow and recovery |

## 3. Fault injection design
Build an explicitly marked demo/test pause or checkpoint hook in isolated **separate** run, around controllable boundaries. It can emit "fault demo armed at stage X", wait at that specific boundary for a kill by operator, then restart without the hook (persist intent and actual stage, do not alter completion receipt). No synthetic crashed event in data. Do not rely on graceful Ctrl+C alone to prove abrupt recovery: use process termination in a safe local demo environment after confirming exact PID and ownership, avoid killing unrelated processes. Kill only this test runner. A hard kill may leave child process; supervisor should detect and safely terminate/recover owned worker. Test on OS used. Record screenshot/terminal showing actual PID and before state; after restart same persisted run ID and checkpoint. Show actual remote candidate count and operation IDs. Expected: one branch/PR, no completed operation duplicate. Incomplete actions may need recovery/reconciliation; state accurately. Test read-only dashboard can reconnect. Do not inject failure into uninterrupted qualifying shift unless official guidance allows and real duration still qualifies; use a separate test to avoid doubt.

### 4. Real fixture repository plan
Use a new public owner-controlled `nightwatch-demo-target`, a small but real TypeScript library or mini service e.g. task scheduling for maintenance tickets, with realistic validation, unit tests, utility functions and meaningful coverage, trusted CI and Sonar Cloud binding. Keep main healthy. In a controlled source feature PR, introduce a legitimate regression (such as comparator error, boundary handling or improper optional value) and, if verified with actual Sonar analysis, a real new-code issue. Do not use secrets or security exploit code. The target code/test must not hardcode the fix into runtime. Build fixture via Tirion during hackathon, commit baseline and intentional source change with honest labels. Verify failure by actual test, issue/check. Capture original PR URL and SHA. Let live NIGHTWATCH read and propose a repair in its companion PR. No prewritten patch in worker. If a second candidate genuinely fails analysis, feed actual gate conditions into Tirion; do not engineer fake statuses. If candidate passes first try, show successful loop and original failed evidence; independently exercise gate failure test.
If PR analysis on plan/config unavailable, stop claiming exact PR gate and fix binding; app may demonstrate transparent blocked state, but primary competition claim needs real verification. Do not misrepresent separate target fixture as app main project.

### 5. Evidence packet format
Export from canonical events and verified upstream URLs, sanitize. Directory proposal:
```text
runs/<actual-shift-id>/
  shift-summary.json
  events.jsonl
  timeline.log
  proof-capsules/
    <task-id>-<attempt>.json
  brief.md
  evidence-manifest.json
  checksum-list.txt
docs/evidence/
  qualification.md
  restart-demo.md
  integration-smoke-tests.md
  links.md
```
JSON events use real ISO UTC timestamps with local rendering and chronological sequence. Fields eventId, seq, shiftId, mode, actor, action, taskId?, attemptId?, outcome, checkpointRef?, operationId?, evidenceIds?, durationMs?, sanitized details. A human-readable export is derived, never separately invented. In manifest include actual app git revision, target repo links, shift mode, start/end timestamps, event min/max sequence, file hashes and sizes, integration versions, real provider receipt links and any limitations/redactions. For separately recorded recovery reference distinct run ID, event range and recorded video segment. Never store raw tokens, provider credentials, private account content, raw env or unrestricted model results in public repo. Hashes prove consistency of exported file only, not origin authenticity. Keep raw state restricted.

Evidence scoring mapping (target artifacts, not awarded points):
- 25 Tirion/Sonar: real development session clip/commit series, process receipt, source failure and actual candidate diff, app main gate URL, candidate exact gate, real check evidence.
- 25 Omega: agent handoff messages and workflow IDs, checkpoint store proof, real >=6h uninterrupted log, separate hard-kill/restart sequence, reused receipts/dedup evidence.
- 20 integration: visible end-to-end graph with actual IDs, every repair path exclusively Tirion, feedback loop if real, deterministic readiness blocks red/unknown and stale, required status checks.
- 20 utility/trust: narrowly scoped permission and branch policy, real workload, human review, report escalations, repeatable setup, tested failure modes and documented residual risk.
- 10 demo: under 180 seconds, real end-to-end proof and pull-the-plug. No slide-only demo.
Bonus report: useful concise handover with real failed/blocked rows, source links and next actions. Never misreport guessed time saved.

### 6. Release and submission acceptance checklist
- [ ] Public newly created project repo during contest, README and running instructions.
- [ ] Actual main branch quality gate pass for NIGHTWATCH; link public Sonar project.
- [ ] Real target fixture and real Sonar candidate proof visible.
- [ ] Actual Tirion primary implementation evidence plus runtime invocation.
- [ ] Real Omega workflow, handoffs, native checkpoints and scheduled/polling.
- [ ] True continuous 6h+ unattended run during event; log actual start/end and gaps; no manual interventions.
- [ ] Separate real hard interruption/restart and no repeated completed work demonstrated.
- [ ] Real code and tests; lint/build/coverage honest.
- [ ] No secret in public artifacts; no auto merge or source branch mutation.
- [ ] All critical statuses correctly distinguish failed/unknown/pending/stale/pass.
- [ ] Feedback on both tools based on actual experience.
- [ ] 3-minute maximum video uploaded and accessible.
- [ ] Optional report and social entries on time. Star Omega if desired.
If any qualification box remains incomplete, state it plainly. No visual workaround or fabricated evidence can substitute.
