# ADR 0002: where the build differs from the specification

Date: 2026-12-23 (IST).

| Specified | Built | Why |
|---|---|---|
| Omega agent roles and handoffs | An Omega workflow of tool steps, plus Omega's subagent runner to supervise the Tirion process. No model-driven agents | The control decisions are deterministic, and no model key was available |
| Omega scheduling | A polling loop in `src/engine/runner.ts` | Omega schedules were never verified |
| `omega-sdk`, `omega-memory` | Not installed | Nothing used them |
| SSE updates | The console polls every 5 seconds | Simpler |
| Preflight checks branch protection and a Tirion smoke test | Both reported as `unknown` | Protection needs an admin token; a smoke test spends model credit |
| Attempts advance one candidate branch | One branch and pull request per attempt | A retry starts from the source head, so it is not a fast-forward |
| Visual rail labelled "Tirion" | Labelled "Repair" unless a real Tirion receipt exists | Never attribute a scripted edit to Tirion |

The agent activity panel from the UI specification is not built: there are no agents whose
activity it could truthfully show.
