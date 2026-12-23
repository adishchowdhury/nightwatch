# Night Shift submission answers

Written 2026-12-23. **Read the "cannot be answered" section first:** three required fields have no
truthful answer yet, so the form cannot be completed honestly as things stand.

---

## Part 1

### Project title
NIGHTWATCH — pull-request recovery that refuses to claim more than it proved

### GitHub repository
https://github.com/adishchowdhury/nightwatch (public)

### Demo video
**Cannot be answered.** No video exists, and the form asks it to show Tirion building the project.
Tirion did not build this project: Claude Code wrote the code because Tirion had no model
provider. Recording something that implies otherwise would be a staged demo.

### SonarQube Cloud project
**Cannot be answered.** The project has not been imported. `sonarcloud.io/api/components/show?component=adishchowdhury_nightwatch`
returns 404, and the `sonar` CI job fails on every commit because `SONAR_TOKEN` is not set. There is
no passing gate on `main` to link to.

### Run log
**Cannot be answered.** `runs/sample-run/` holds a real run, but its span is seconds, not six hours,
and it uses sample stand-ins for GitHub, SonarQube and the repair worker. Its own report says
"this is not evidence of a real run". There is no unattended six-hour log.

### What chore do your agents take care of, and how do they work?

NIGHTWATCH takes the night shift on failing pull requests in one allowlisted repository, and stops
at the point where a human judgement is needed.

One work item is an eligible failed PR at an exact head/base pair. The pipeline is a durable Omega
workflow of tool steps, one attempt per run:

1. **Discover** — reads open PRs and their failing checks from GitHub.
2. **Scope** — a pure admission function decides eligibility: protected paths, test files, policy
   version, attempt budget. A denial is terminal and recorded with its reason.
3. **Repair** — the only step that may change code, and it runs the real Tirion CLI headless in a
   clean workspace with `--access workspace --shell-sandbox required --prompt-permission-mode
   fail-on-ask --allow-network=deny`. PR text never reaches argv; the prompt goes in over stdin. A
   run counts as completed only when the process exits 0, Tirion's own record says `completed`, and
   neither `sandbox_degraded` nor `approval_bypass` is set.
4. **Verify** — the diff is re-checked against policy, then the repository's own tests run against a
   fresh export of the exact tree, and the tested tree SHA is stored with each result.
5. **Publish** — commits the repair, pushes a per-attempt branch and opens a separate candidate PR.
   It never pushes to the base branch, never force-pushes and calls no merge endpoint.
6. **Watch** — reads required GitHub checks and the SonarQube verdict, and asks a pure readiness
   function for a verdict.

There are no chat-style agents, and the console says "workflow step" rather than inventing an LLM
persona for deterministic code.

**How they use Tirion and SonarQube.** Tirion is the only thing allowed to author a repair; nothing
else may edit source at runtime. SonarQube is read for the quality gate on the candidate commit, and
a verdict counts only if the analysed commit equals the candidate SHA both before and after the
read. A gate from a different commit, a cached global gate or a pending analysis is never "ready".

**How they resume after you pull the plug.** SQLite is the business ledger and Omega's checkpoints
hold execution state. Every external effect records intent before it is attempted and a receipt
after it is reconciled, under a stable key. On restart, anything with intent and no receipt is
compared against the remote — the branch by `ls-remote`, the PR by branch plus a task marker — so a
push or PR that happened just before the kill is adopted rather than repeated. A repair interrupted
mid-call is thrown away and run again from a clean workspace, because a half-written patch is not
evidence. `npm run demo:pull-the-plug` kills the process with a real SIGKILL at three points; each
time it resumes to the same state with exactly one branch and one candidate PR.

Absent evidence is always unsafe: every unknown fails closed.

### How far did you take Tirion, Omega and SonarQube?

Honestly, further on Omega than on the other two.

**Omega (1.9.0, `@future-agi/omega-core`) — real and load-bearing.** The attempt is a real
`defineWorkflow` of `inputStep`/`toolStep`/`outputStep` run by `AgentWorkflowRunner`, with
`workflow.checkpointed` files and `FileWorkflowRunStore` + `workflowRunStoreToolJournal`. Resume is
exercised by real SIGKILLs in the test suite, not simulated. A probe established what the journal
actually guarantees, which changed the design: a tool killed mid-call is reported as indeterminate
and not re-run, so every publishing step is written to reconcile against the remote and marked
idempotent.

**Tirion (0.6.0.998) — installed and wired, never successfully run.** The adapter is real and the
headless flags were verified against the installed binary rather than copied from docs. But with no
provider configured, every run returns a `failed` result record, so no repair has ever been
produced. The success-path fields of `result-json` are therefore unverified. **The code in this
repository was written by Claude Code, not Tirion** — recorded in `docs/ADR/0001`, and every commit
says so. That means the "Tirion is the main build tool" requirement is not met.

**SonarQube — adapter written, never run against the service.** It is coded against
`api/project_pull_requests/list` and `api/qualitygates/project_status` with SHA correlation, and
tested against a fake. No project exists, so it has never spoken to SonarQube Cloud.

What is genuinely finished: the policy and readiness rules, the crash-safe ledger, Git handling that
keeps the token away from repository-controlled config, the runner, the console, and 70 passing
tests with CI green on `main` for everything except the Sonar job.

---

## Part 2 — Morning report (optional)

`runs/sample-run/report.md`, generated from the persisted ledger, not written by hand. It leads with
what was *not* fixed and marks itself as sample data. Honest, but it describes a seconds-long sample
run, so it is weak evidence.

---

## Part 3 — Feedback

### What did you like about Tirion, and what would you improve?

**Worked.** The headless surface is genuinely good for supervision: `--prompt -` over stdin,
`--format result-json`, and a result record carrying `outcome.status`, `exit_code`,
`sandbox_degraded` and `approval_bypass` meant I could write an adapter that refuses to call a run
successful unless the process, the record and the sandbox all agree. `--max-model-requests` and
`--timeout` make the budget enforceable from outside. Distinct exit codes (75 for provider
connection, 143 on timeout) let me classify failures as retryable or not without parsing prose.
`tirion doctor` was useful and honest about what was missing.

**Broke / cost time.** With no provider configured, the failure arrives as a generic `failed` record
plus "Choose primary credentials in this Provider profile's Authentication settings" — accurate, but
it took a while to connect that to "run `tirion auth set <provider>`". The CLI also emits telemetry
to a host that is not obviously documented, which fails noisily in a locked-down network.

**Missing.** Three things. First, a documented JSON schema for the *success* path, so an integrator
can write the adapter before spending model credit; I could only verify the failure shape. Second, a
`--dry-run` or credential-free self-check that exercises the full result-record path. Third, and
most important for this use case: `--prompt '!command'` executing a shell command outside the
sandbox is a sharp edge when any untrusted text is nearby. It deserves a loud warning in the
reference, or a flag to disable `!` handling entirely.

### What did you like about Omega, and what would you improve?

**Worked.** Durable execution is the real thing here, not a wrapper. `workflow.checkpointed` writing
via atomic rename meant a SIGKILL mid-write never left a corrupt checkpoint — I tested that
specifically. Resuming re-entered the workflow at the right step and returned completed steps'
stored outcomes rather than re-running them. `FileWorkflowRunStore` with
`workflowRunStoreToolJournal` gave a usable record of what each tool did. `CommandSubagentRunner`
with `LocalSandbox({ inheritEnv: false })` was exactly right for supervising a worker process that
must not inherit credentials.

**Broke / cost time.** The most valuable behaviour was also the least discoverable: a tool killed
*after* it started but before its result is journalled is treated as having an indeterminate
external effect and is not retried, so the whole workflow fails rather than silently double-acting.
That is the correct and safe default, but I only learned it by writing a probe that killed a process
mid-tool and diffing the outcomes with and without the journal and with
`annotations: { idempotent: true }`. It cost an hour and it changed my architecture.

**Missing.** First, documentation of that at-least-once/indeterminate contract up front — it is the
single most important thing an integrator needs. Second, clarity on the boundary between Omega's
checkpoints and an application's own database: I ended up defining one owner (SQLite is the business
ledger, Omega owns execution position) and reconciling on restart, and I would have liked guidance
rather than inventing it. Third, the agent/handoff APIs exist but need a model provider, so I could
not evaluate them at all; a scripted-model path for testing handoffs without spending credits would
have let me use far more of the library.

---

## Part 4 — Social posts
Yours to write. Nothing here should be posted on your behalf.
