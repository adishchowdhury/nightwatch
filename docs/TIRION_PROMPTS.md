# Tirion handoff prompts

> **Note, 2026-12-23:** the product code now exists and was written by Claude Code, not Tirion
> (see [ADR 0001](ADR/0001-built-without-tirion.md)). For Tirion to be the main build tool it has
> to build the product itself. Say in the README whichever route you take.

Paste one phase at a time into Tirion in the repository root. Paste the preamble once per new
session. Keep the transcripts: they are your Tirion evidence. Commit after each phase.

## Preamble

You are the primary implementation engineer for NIGHTWATCH. Read `CLAUDE.md`,
`docs/SRS_ARCHITECTURE.md`, `docs/PRD.md`, `docs/QA_EVIDENCE_SPEC.md`,
`docs/INTEGRATION_NOTES.md` and `docs/BUILD_PLAN.md`. `INTEGRATION_NOTES.md` holds behaviour
verified against the installed Omega 1.9.0: trust it over memory, and import
`@future-agi/omega-core`, never `@omega/core`. `docs/probes/` shows working calls. Plan
first, then implement only the phase I give you. Never fake a result, status or log, never
weaken or skip a test, never add a merge operation. End with: files changed, commands run
with their real output, and what is still blocked.

## T0 — Toolchain and gate

Set up TypeScript strict (no implicit any, no ts-ignore), a test runner with coverage, lint,
`npm run lint|typecheck|test|build`, `.github/workflows/ci.yml` (locked install, those four,
then the official SonarQube Cloud scan) and `sonar-project.properties`. Check the scanner
action's current inputs in its own documentation; invent none. Add one small real module
with tests so the first gate measures real code. No scan exclusions for source.

## T1 — Domain core

Implement `src/domain/` from SRS sections 4, 5 and 8: types, Zod schemas, task identity,
transition guards, deterministic patch policy and the pure readiness predicate. No I/O.
Tests: U01–U07, U09–U11, U13–U15, U19. Missing or unknown evidence is never `ready`.

## T2 — Omega spine

Implement the durable workflow with Scout, Repair and Examiner handoffs, the SQLite business
ledger, per-PR lease, operation intents and receipts, and reconciliation on start. Configure
the Omega tool journal with a run id that survives restart. Every side-effecting tool either
reconciles external state before acting and is marked `idempotent`, or is left unmarked and
its "indeterminate" refusal maps to `NEEDS_HUMAN`. Prove it with a test that SIGKILLs a real
child process at each effect boundary (I16–I19) using adapters clearly named as fakes.
Also provide `npm run demo:pull-the-plug`: a clearly labelled fixture run that a judge can
run without our credentials, kill, restart, and see that finished steps are not repeated.
Before writing handoffs, run a small smoke test of Omega handoffs with the configured model
and record the result in `INTEGRATION_NOTES.md`.

## T3 — Real adapters

GitHub discovery for same-repository PRs on the allowlisted repo; per-task workspace; Tirion
worker through Omega's `CommandSubagentRunner`, prompt on stdin, bounded time and output, no
GitHub or Sonar credential in its environment; measured git diff checked against policy;
fixed allowlisted local checks; companion PR on an agent-owned branch with a stable marker,
never force-pushed. First run `tirion --help` and compare it with the headless section of
`INTEGRATION_NOTES.md`. Start from: `--cd <workspace> --prompt - --format result-json
--prompt-permission-mode fail-on-ask --access workspace --shell-sandbox required
--allow-network=deny --no-subagents --max-model-requests <n> --timeout <s>`. Untrusted text
goes on stdin only, after fixed instruction text, never in argv. Check that the worker can
still authenticate with its environment isolated.
Tests: I02, I03, I09–I11, I15, U16, U17.

## T4 — Sonar gate

Tie the Sonar verdict to the exact candidate SHA as SRS section 7 describes, starting from
the correlation in `INTEGRATION_NOTES.md`.
Record the real evidence chain in `INTEGRATION_NOTES.md`. If it cannot be proven, return UNKNOWN. Never
use the main-branch status. Feed real failed conditions back to the repair step, within the
attempt limit. Tests: I04, I13, I14, U12, U15.

## T5 — Runner and launch

`npm run preflight` and `npm run runner -- start|resume|status`, with `--state-dir` and
`--duration-minutes`. Live mode fails closed if any credential or capability is missing.
Heartbeats and poll results are logged as real events. Finish with one real rescue on the
demo target and list its URLs and SHAs.

## T6 to T8

Use Prompts C, D and E in `docs/BUILD_AND_DEMO_RUNBOOK.md`. Work in a separate git worktree
with a separate state directory while the qualifying run is active.

## Review loop

After each phase, give Claude the diff and test output to review against the FR and test
IDs. Paste its findings back into Tirion as the next instruction.
