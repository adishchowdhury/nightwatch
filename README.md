# NIGHTWATCH

Autonomous pull-request recovery, with proof. A Night Shift hackathon project.

> **Provenance.** All product code and tests here were written by **Claude Code, not by
> Tirion**: no model key was available to Tirion at the time. The hackathon requires Tirion to
> be the main build tool, so this code does not meet that requirement.
> [ADR 0001](docs/ADR/0001-built-without-tirion.md) has the detail.

It looks for a failing pull request in one allowlisted repository, has Tirion make a small
repair, checks it independently, publishes it as a separate candidate PR and waits for CI and
SonarQube Cloud results on that exact commit. A person reviews and merges on GitHub.
NIGHTWATCH never merges.

## What has and has not been run

| Piece | State |
|---|---|
| Policy, readiness, ledger, Git handling, runner, console | tested; CI runs type check, lint, tests and build |
| Omega workflow, checkpoints, tool journal, resume after `SIGKILL` | tested with real Omega and real process kills |
| GitHub and SonarQube Cloud adapters | tested against a fake network only; **never run against the services** |
| Tirion repair | adapter written; **no successful Tirion run**, as none had a model key |
| SonarQube analysis of this repository | **not set up**: the CI `sonar` job fails until `SONAR_TOKEN` exists |
| A real rescue, and the six-hour run | **not done** |

## Try it without any keys

Needs Node 22.18 or later and Git. These use **sample** stand-ins for GitHub, SonarQube and the
repair worker, with real Git, SQLite and Omega. Sample runs are never marked ready.

```bash
npm ci
```

```bash
npm test
```

Kill the process at the three worst moments and resume it:

```bash
npm run demo:pull-the-plug
```

Open the operator console on http://127.0.0.1:4173:

```bash
npm run demo:console
```

## The console as a static demo

The console reads a local SQLite ledger over a local-only API, so the live one cannot run on a
serverless host. What can is a **frozen snapshot**: the build runs a sample shift and writes each
API payload as a file beside the page, so the same React app runs with no server.

```bash
npm run build:demo
```

That writes `dist/web`, which any static host serves. `vercel.json` already points Vercel at it,
so importing the repository needs no settings and no environment variables. The page carries a
banner saying it is a frozen sample, nothing is running, and no repair in it came from Tirion.

## Running it for real

1. Copy `nightwatch.config.example.json` to `nightwatch.config.json` and edit it. Use only a
   repository you wrote and reviewed: its tests run on your machine without a container.
2. Set `GITHUB_TOKEN` (fine-grained, that repository only) and `SONAR_TOKEN`.
3. Give Tirion a model: `tirion auth set <provider>`, then check `tirion auth status`.
4. Then:

```bash
npm run preflight
```

```bash
npm run runner -- start --minutes 390
```

After an interruption, continue the same shift:

```bash
npm run runner -- resume
```

```bash
npm run runner -- status
```

```bash
npm run runner -- evidence
```

```bash
npm run console
```

Run `npm run build` once before `npm run console`.

## How it works

```
discover -> scope (policy) -> QUEUED
   Omega workflow:  prepare -> repair (Tirion) -> verify (diff policy, local tests) -> publish
watch: GitHub checks + SonarQube verdict on the candidate commit -> readiness
```

- **One authority.** SQLite holds what happened; Omega checkpoints say where to restart.
- **Intent first.** Each commit, push and pull request is recorded before it is attempted. On
  restart, anything without a receipt is compared with the remote before being repeated. A
  repair cut off mid-call is thrown away and run again.
- **Fails closed.** Missing, unrecognised or older-commit evidence is never "ready".

## Limits and risks

- Tests and the repair worker run as the same user as the runner. A hostile test could read
  that user's files and processes. Run the runner in a disposable machine or container, with a
  token limited to the target repository.
- If the base branch moves, open candidates go stale and are not rebuilt until the source PR
  gets a new commit.
- Preflight cannot check branch protection or whether Tirion's model key works.

## Documents

[Operator checklist](docs/OPERATOR_CHECKLIST.md) · [Integration notes](docs/INTEGRATION_NOTES.md)
· [Decisions](docs/ADR/) · [Build plan](docs/BUILD_PLAN.md) · [Tirion prompts](docs/TIRION_PROMPTS.md)

Specifications: [PRD](docs/PRD.md) · [Architecture](docs/SRS_ARCHITECTURE.md) ·
[UI/UX](docs/UI_UX_SPEC.md) · [QA](docs/QA_EVIDENCE_SPEC.md) ·
[Runbook](docs/BUILD_AND_DEMO_RUNBOOK.md) · [Master prompt](docs/MASTER_PROMPT.md)

## Tools used

- **Claude Code**: all product code and tests, the planning notes, the probes and repository
  setup.
- **Tirion**: none of the code so far. It is the runtime repair worker, not yet run with a model.
- The specifications came from the project's build kit.

## License

[MIT](LICENSE)
