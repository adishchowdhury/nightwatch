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
| Tirion CLI | **not installed, not verified** | the installer was not run in this container |
| SonarQube Cloud | **not verified** | `sonarcloud.io` blocked by the container's network policy |
| GitHub app repo | **verified** | `adishchowdhury/nightwatch`, public, created 2026-12-22T17:33:05Z, numeric id 1507504477 |
| Demo target repo | **not set up** | |
| Branch protection, CI, quality gate | **not set up** | |
| Official rules and judging page | **not verified** | `www.wemakedevs.org` blocked; the kit's summary is taken as is |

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

1. Tirion: install, sign in, `tirion --version`, `tirion --help`, one headless edit in a
   throwaway directory. Record the real flags and result schema here.
2. A model provider for the Omega agent roles (handoffs need one). A scripted model does not
   count for a live run.
3. SonarQube Cloud: confirm PR analysis works on your plan, and how to tie a verdict to a
   commit SHA.
4. A machine that stays awake and online for at least 6h30m. This cloud container does not
   qualify: it is reclaimed after inactivity.
