# NIGHTWATCH

Autonomous pull-request recovery, with proof. A Night Shift hackathon project.

**Status: planning and preflight. There is no product code yet**, and no GitHub, Sonar or
Tirion integration has been run.

The goal: find an eligible failing pull request, have Sonar Tirion make a small repair,
check it independently, publish it as a separate candidate PR, and wait for real CI and
SonarQube Cloud results on that exact commit. A person reviews and merges on GitHub.
Future AGI Omega provides the durable workflow.

## Start here

1. [Operator checklist](docs/OPERATOR_CHECKLIST.md): accounts and machine setup.
2. [Build plan](docs/BUILD_PLAN.md): phases, risks and time cutoffs.
3. [Tirion prompts](docs/TIRION_PROMPTS.md): the implementation handoff.
4. [Integration notes](docs/INTEGRATION_NOTES.md): what has been verified.

Specifications: [PRD](docs/PRD.md) · [Architecture](docs/SRS_ARCHITECTURE.md) ·
[UI/UX](docs/UI_UX_SPEC.md) · [QA](docs/QA_EVIDENCE_SPEC.md) ·
[Runbook](docs/BUILD_AND_DEMO_RUNBOOK.md) · [Master prompt](docs/MASTER_PROMPT.md)

## Verify the Omega behaviour we rely on

Needs Node 22.18 or later. No keys or model needed.

```bash
npm ci
```

```bash
node docs/probes/omega-resume-probe.mjs
```

```bash
node docs/probes/omega-worker-probe.mjs
```

## Tools used

The product code is to be written with Tirion, the main build tool. Also used: Claude Code
(planning, review, the integration notes, the verification probes and repository setup).
The specifications came from the project's build kit.

## License

[MIT](LICENSE)
