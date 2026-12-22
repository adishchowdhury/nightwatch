# Build plan

The pre-code response that `MASTER_PROMPT.md` asks for. Written by Claude (planning).

## 1. Repository inventory

Specs (`CLAUDE.md`, `docs/`), pinned Omega packages, two verification probes. **No product
code yet.**

## 2. Risks

| # | Risk | State | What to do |
|---|---|---|---|
| R1 | Unattended run needs 6h+ before 2026-12-23 23:59 IST | open | host machine chosen tonight; launch cutoff in section 5 |
| R2 | Tirion not yet installed or signed in | **blocker** | operator, first |
| R3 | SonarQube PR analysis and SHA correlation unproven | candidate path found in API docs | prove it on the demo target before building the gate code |
| R4 | Omega handoffs need a model key or local model | open | choose before Phase T2 |
| R5 | A step killed mid-effect is refused on resume | verified | reconcile-then-act tools, see `INTEGRATION_NOTES.md` |
| R6 | No real worker isolation yet | open | owner-written demo repo only; say so in the README |
| R7 | PRs opened with the Actions `GITHUB_TOKEN` may not trigger CI | open | use a fine-grained PAT; verify with one candidate PR |
| R8 | Nothing to repair during the run | open | have the source PRs open before launch |
| R9 | Rules require an open-source license | MIT added on the development branch | merge to `main` before submitting |
| R10 | Judges may run the pull-the-plug test themselves | open | T2 ships a one-command recovery test that needs no private credentials |

## 3. Vertical slice, in dependency order

| Phase | Deliverable | Done when |
|---|---|---|
| T0 | TypeScript strict toolchain, tests, lint, CI, Sonar scan | main gate passes on real code |
| T1 | Domain: identity, transitions, policy, readiness | U01–U07, U09–U11, U13–U15, U19 pass |
| T2 | Omega spine: workflow, journal, ledger, lease, resume | I01, I16, I18, I19 pass with fakes |
| T3 | GitHub discovery, workspace, Tirion worker, local checks, publication | I02, I03, I09–I11, I15 |
| T4 | Sonar gate and candidate correlation | I04, I13, I14, U12 |
| T5 | Preflight, runner `start` / `resume` / `status`, one live rescue | E01, then **launch** |
| T6 | Read API and evidence export | U18, U20 |
| T7 | UI: Command Center, Rescue detail, Ledger, Brief | E08 |
| T8 | Crash demo, audit, video, submission | E05, checklist |

## 4. Delegation

Tirion writes the product code, phase by phase, with `docs/TIRION_PROMPTS.md`. Claude plans,
reviews against FR and test IDs, runs tests and inspects evidence. Each commit says who
wrote it. A manual or Claude-written fix is labelled as such.

## 5. Cutoffs (IST, 2026-12-23)

| By | Must be true | If not |
|---|---|---|
| 02:00 | R2 cleared; Sonar projects imported; T0 gate passing | drop P1 items now |
| 09:00 | one real rescue attempted end to end | cut the retry loop and the second scenario |
| **12:00** | **qualifying run started**, 390+ minutes | cut UI to one capsule page plus brief |
| 16:00 | latest start that still leaves time to record and submit | |
| 21:00 | video recorded | |
| 22:30 | submitted | |

17:59 is the last start that can reach six hours at all. It leaves nothing for submission.

## 6. Routes

`/shift/:id` command center (Proof Rail, queue, agent activity) · `/shift/:id/rescues` ·
`/tasks/:id` proof capsule · `/shift/:id/ledger` · `/shift/:id/brief` · `/settings`.
Detail is in `UI_UX_SPEC.md`. Build `/tasks/:id` and the brief first.

## 7. Acceptance

The release checklist in `QA_EVIDENCE_SPEC.md` section 6. The minimum that must be real:
one Tirion repair of a real failing PR, an exact-SHA Sonar verdict (or an honest UNKNOWN),
a 6h+ unattended run, a separate kill and resume, a passing main gate, a demo under 3 min.

## 8. Not building

Merging, deploys, fork or untrusted repos, multi-repo, other languages, accounts, billing,
chat, incident tooling, dependency updates, vector stores, webhooks.
