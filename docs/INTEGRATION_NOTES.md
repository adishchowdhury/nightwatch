# Integration notes (preflight)

Recorded 2026-12-22 (UTC) in a Linux x86-64 cloud container. Written by Claude during
preflight. Only rows marked **verified** were run. Everything else is open.

## Status

| Integration | State | Evidence |
|---|---|---|
| Node / npm / git | **verified** | Node v22.24.0, npm 10.9.9, git 2.43.0 |
| Omega 1.9.0 (workflow, checkpoint, tool journal, CLI runner) | **verified, model-free** | probes below |
| Omega agent roles and handoffs | **not verified** | exports exist; needs a model provider |
| Omega schedules | **not verified** | exports exist |
| Tirion CLI | **installed; no successful run** | 0.6.0.998, release signature verified by the installer. The headless flags the adapter passes are accepted; with no provider it returns a `failed` result record |
| SonarQube Cloud | **not verified against a project** | public API description read; no project exists yet |
| GitHub app repo | **verified** | `adishchowdhury/nightwatch`, public, created 2026-12-22T17:33:05Z, numeric id 1507504477 |
| Demo target repo | **not set up** | |
| CI on the app repo | **build job verified** | typecheck, lint and tests passed on GitHub's runners |
| Branch protection, quality gate | **not set up** | the `sonar` job fails until `SONAR_TOKEN` exists |
| Official rules and judging page | **read** | see below |

## Official rules (read 2026-12-22 from wemakedevs.org/hackathons/nightshift and /rules)

The deadline (Dec 23, 11:59 PM IST), the 6-hour unattended run, the 3-minute video and the
25/25/20/20/10 scorecard match the build kit. These points the kit omits or understates:

- The repo needs an **open-source license**. MIT was added in `LICENSE`.
- Tirion must be the **main** build tool, and the README must **list any other tools used**.
- "For the top finalists, the judges run the pull-the-plug test themselves."
- The run log goes in a `runs/` folder in the repo.
- The main branch must pass "the event's SonarQube quality gate". The gate must not be
  changed or weakened.
- Answering a question from the agents during the run counts as touching them.
- Faked logs, staged demos or recycled projects mean disqualification.

## Tirion headless (documented at tirioncode.com/reference; success path never run)

Observed with no provider configured (exit 1): a JSON object with `schema_version`,
`outcome.status`, `exit_code`, `exit_classification`, `tools`, `permissions`, `usage`,
`model_steps`, `sandbox_degraded`, `approval_bypass` and `error`. The adapter counts a run as
completed only with exit 0, `outcome.status: "completed"` and both flags false.

A cloud session cannot store an Anthropic API key as a network secret.

`tirion --prompt -` reads the prompt from stdin. `--cd DIR`, `--format result-json`,
`--result-file FILE`, `--timeout SECONDS`, `--max-model-requests N`, `--no-subagents`,
`--access manual|workspace|auto|full`, `--shell-sandbox required|best-effort|off|external`,
`--allow-network[=hosts|deny]`, `--output-schema`.

- The default `--prompt-permission-mode` is **`allow-and-record`**. Always pass `fail-on-ask`.
- The default shell sandbox is `best-effort`, which can run unconfined. Pass `required`.
- `--prompt '!command'` runs a shell command **outside** the sandbox. It applies to text
  typed on the command line, so never put PR, log or Sonar text in argv. Use stdin.
- Registry downloads stay possible under `workspace` access unless `--allow-network=deny`.
- For untrusted repository code, the docs say to set `hide_credentials_from_commands = true`
  under `[permissions.shell_sandbox]`.
- In `result-json`, read `outcome.status` (completed, incomplete, failed, cancelled) and
  `final_text`. `exit_classification` is one of success, incomplete, failure,
  permission_fail, structured_output_invalid, budget_cap, connection_lost, cancelled.
- Exit codes: 0, 1, 2/3 (bad arguments or session), 75 (provider connection), 130/143.
- The session id is printed on stderr at startup.

## SonarQube Cloud API (public `api/webservices`, not run against a project)

| Endpoint | Parameters | Use |
|---|---|---|
| `api/project_pull_requests/list` | `project` | the documented example returns `commit.sha` and `status.qualityGateStatus` per PR |
| `api/qualitygates/project_status` | `pullRequest` or `analysisId`, `projectKey` | gate status and conditions with `errorThreshold` and `actualValue` |
| `api/project_analyses/search` | `project`, `branch` | the example returns `revision` (commit SHA) per analysis |
| `api/issues/search` | `componentKeys`, `pullRequest` | findings to feed back to the repair step |
| `api/ce/task` | `id` | scanner task completion |

Candidate correlation to try first: require `commit.sha` from the PR list to equal the
candidate SHA, read `project_status` for that PR, then read the PR list again and require
the same SHA. Anything else is UNKNOWN. This rests on a documentation example: confirm it
on the demo target before relying on it.

## Omega: verified facts

Pinned in `package.json`: `@future-agi/omega-core`, `-sdk`, `-memory`, all `1.9.0`
(`npm audit --omit=dev`: 0 vulnerabilities on the date above).
Cookbook read at `future-agi/omega@7a8d395b9aba9d19bbd08053443070005428153a`.

**Imports.** The cookbook imports `@omega/core`, the monorepo's internal name. From npm,
import `@future-agi/omega-core`. Test helpers are at `@future-agi/omega-core/testing`
(scripted models: tests only, never live). `SqliteWorkflowRunStore` comes from the package
root; there is no `./sqlite` subpath.

**Workflows.** `defineWorkflow` + `inputStep` / `toolStep` / `outputStep`, run by
`AgentWorkflowRunner`. A workflow of tool steps only runs with an empty `ProviderRegistry`.

**Checkpoints.** `onEvent` receives `workflow.checkpointed` and is awaited before the next
superstep. Write `event.checkpoint` atomically (temp file, rename). Resume with
`runner.resume(workflow, { input: checkpoint.state.input }, { checkpoint })`.
`resume` can **return** `status: "failed"` without throwing, so check the status.

**Tool journal.** Pass
`journal: workflowRunStoreToolJournal(new FileWorkflowRunStore(path), stableRunId)`.
Without a journal, completed work can run twice.

### Crash probe (`node docs/probes/omega-resume-probe.mjs`)

Three steps: observe, repair, publish. A real `SIGKILL`, then resume.

| Kill point | Configuration | Result after resume |
|---|---|---|
| inside `publish` | journal, not idempotent | **refused**: "external effect is indeterminate"; status `failed`; publish ran once |
| inside `publish` | journal, `annotations: { idempotent: true }` | publish ran **twice**; succeeded |
| inside `publish` | no journal | publish ran twice; succeeded |
| after `repair` returned, before its checkpoint was saved | journal | repair **not** re-run (replayed from journal); succeeded |
| after `repair` returned, before its checkpoint was saved | no journal | repair ran **twice** |

### Design consequences

1. Always configure the journal, with a run id that stays the same across restarts.
2. Mark a side-effecting tool `idempotent` only if its body reconciles first: look for the
   branch, PR marker or receipt, and act only if it is absent. Publication tools need this.
3. A Tirion step may be marked `idempotent` only if it discards and rebuilds the workspace
   from the captured SHA before invoking, and records each invocation as a new one.
4. Without the annotation, an interrupted step ends the run. Map that to `NEEDS_HUMAN`,
   not to a generic failure.

## Omega CLI worker (`node docs/probes/omega-worker-probe.mjs`)

`CommandSubagentRunner` with `LocalSandbox({ inheritEnv: false })`, against a stand-in CLI:

- No shell: `a;echo INJECTED` and `$(id)` arrived as literal arguments.
- `task` is delivered on stdin.
- A secret in the parent environment was not visible. The child saw `HOME`, `PATH`, `TEMP`,
  `TMP`, `TMPDIR` and `_OMEGA_SBX_REAP_ID`. `HOME` was overridden by the profile.
- On timeout: `status: "timed_out"`. The grandchild was a zombie when `run` returned and
  gone 4 s later.
- 20 MiB of stdout: about 16 MiB retained, status still `succeeded`. Apply a much smaller
  bound before persisting.

**This sandbox mode is not isolation.** The probe did not test filesystem or network
confinement. Treat the worker as able to read whatever the runner's OS user can read.

**Not verified for Tirion:** where it keeps its login (the installer mentions `TIRION_HOME`
and `$HOME/.tirion`), so overriding `HOME` may sign the worker out. Check this first.

## Other exports seen, not exercised

`SubagentSupervisor`, `FileSubagentSessionStore`, `agent`, `createOmega`,
`createProviderFromModel`, `OMEGA_HANDOFF_TOOL_NAME`, `defineTeam`,
`runDueOmegaDurableTaskSchedules`, `planOmegaDurableTaskSchedule`.

## Open items, in order

1. Tirion: sign in and make one headless edit in a throwaway directory. Check the success
   record against the adapter in `src/adapters/tirion.ts`.
2. GitHub: run `npm run preflight` and one rescue against the demo target.
3. SonarQube Cloud: confirm PR analysis works on your plan and that the PR list returns the
   candidate's commit SHA.
4. A machine that stays awake and online for at least 6h30m. This cloud container does not
   qualify: it is reclaimed after inactivity.
