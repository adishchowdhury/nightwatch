# CLAUDE.md — persistent engineering contract for NIGHTWATCH

## Product identity and operating principles
NIGHTWATCH is a single-user, single-team, allowlisted-repository PR recovery engineer built for Night Shift. It is NOT an autonomous production operator or general code assistant. One work item is an eligible failed PR at an observed exact head/base identity; one repair is a small Tirion-authored patch; one readiness result is independently proven via exact-candidate CI and SonarQube. Treat absent evidence as unsafe. Deliver the product at the intersection of delightful interfaces and rigorous developer automation.

Read MASTER_PROMPT, PRD, SRS_ARCHITECTURE, UI_UX_SPEC, QA_EVIDENCE_SPEC and BUILD_AND_DEMO_RUNBOOK at initial context. Follow their priorities. Investigate source code and installed SDK before modifying. Scope constraints override nice-to-have features. The official rules take precedence over this local plan. Do not assert tools, results, deployments or prizes without evidence.

## Sponsor tool enforcement
- Tirion is primary implementation agent. Claude is allowed to plan, review, inspect, test, troubleshoot and coordinate, but route implementation work through Tirion whenever possible and retain real evidence. Never pretend Claude-generated source is Tirion's work. Developers may make honest manual fixes per rules.
- Runtime source repairs MUST come from the real Tirion worker. No direct LLM editing, deterministic magic fixes or hardcoded successful diffs. Any mocks are simulation-only and explicitly tagged.
- Real Omega packages from @future-agi scope, documented installed APIs, durable workflow tools, agent handoffs, worker supervision and scheduled/polling execution. A normal loop that imports Omega without using it is not acceptable.
- Real SonarQube Cloud and real GitHub checks. A quality gate printed by an AI model, cached global gate, incorrect project status or uncorrelated previous SHA is never a passing candidate verdict.
- Always verify current CLI/package behavior through upstream references, local help and small smoke tests. Do not hallucinate an SDK constructor or endpoint. Pin versions and record test receipts.

## Git and merge discipline
Do not push to main directly through agents. Do not auto-merge, force push, bypass branch protection, rewrite public history, modify workflows, quality profiles, scanner exclusions, code owners, lockfiles, auth, authorization, deployment, security policy or infrastructure as a runtime repair. Protect base branch and require real CI and Sonar statuses. Agent-owned branches and companion candidate PRs are allowed only for explicit repository/namespace permission. Human review in GitHub handles merge (no merge endpoint). Only operate with clean dedicated workspaces, exact expected remote identities, and a task lease. Never push to arbitrary repository URL given by a PR or log.

Normal development: small commits following working tests. Suggested messages: feat(engine), fix(recovery), test(policy), feat(ui), docs(evidence). Do not forge dates or signatures, or misstate provenance. Never include secrets in Git or build outputs. Do not commit node_modules, coverage binaries, state database, credentials, worktrees or unredacted debug logs. Sanitized selected evidence in runs/ is explicitly authorized for submission after inspection.

## Design and implementation defaults
- TypeScript strict, Node >=22.18, React/Vite, server API, durable local SQLite and actual Omega checkpoint/memory mechanisms, JSONL ledger. Single live worker, per-PR lease, explicit resource budgets, strongly typed ports.
- Domain types are independent from framework. Use schema validation at external and agent boundaries. No implicit any, ts-ignore, blanket catch, swallowed errors or magic boolean success.
- Prefer dependency-injected adapters, pure admission/readiness functions, deterministic tests, thin route handlers, one authoritative state owner, persisted domain events over duplicated frontend truth.
- Backend commands use argv arrays, known executable names, controlled cwd, bounded execution time, sanitized environment, no shell interpolation, no untrusted command execution, no injection from PR body. No credentials in logs, LLM prompts, browser, workspace files or artifacts.
- Allow only narrow repair scopes and explicitly owned trusted demo repos. Separate model worker environment from GitHub/Sonar credentials. If true isolation cannot be achieved, do not execute arbitrary downloaded repo scripts; operate only on author-controlled, reviewed fixtures and say so.
- Use trusted fixed tests; prohibit deleting, skipping or weakening tests or quality rules. Candidate readiness must be tied to exact SHA, current base and policy, not a mutable label. Conditions fail closed.
- Upstream response errors have typed category, retryability, evidence and message. Rate limits get capped backoff/jitter, timeouts get UNKNOWN, policy denial is terminal or human review; ambiguous network effects reconcile first.

## Workflow and durability rules
Every state transition is validated and journaled. Persist intent before external effects and receipt after successful reconciliation. Stable task ID = repo ID + source PR + captured source head; separate attempt IDs and candidate commit IDs. No second concurrent task for same PR/branch. Task should release lease cleanly or resume safely after crash. Completed steps return stored outcomes. In-flight effects have stable external identifiers and can be compared with remote state. Never trust absence of a receipt as proof an external action did not happen. Unknown/no match or divergent state blocks safe publication and requires review.

Persist events and state transitions transactionally where possible; log export can lag but reconcile from canonical database. Omega's native checkpoints are used for execution state; database is authoritative business ledger, not a competing scheduler. Define a single ownership boundary and ensure restart reconciles the two. Pin one run ID and state directory. Return same shift from resume and never conflate demo runs with long-run evidence. UI reads persisted events; not fabricated timers.

## UI contract
The visual system is a coherent editorial operations console: navy-black surfaces, restrained one accent, clear status colors, compact technical data, accessible keyboard nav, elegant typography, useful states. Each card must answer a question. Use true data, stable geometry, meaningful relative times with absolute timestamp on hover/detail, visible source mode, last verified timestamps, and stale markers. Default live runner status offline or unconfigured when unavailable, never fake heartbeat. All enabled controls work; show errors and pending states. Primary user path from failed PR to capsule proof must fit a short demo. Morning report is generated from actual persisted evidence.

## Local commands (proposed; implement and document real versions)
- npm ci
- npm run dev (browser + API; runner separate)
- npm run preflight (safe health/capability checks)
- npm run runner -- start [validated config]
- npm run runner -- resume [same run/state]
- npm run runner -- status [same run/state]
- npm run lint
- npm run typecheck
- npm test
- npm run test:integration
- npm run build
- npm run evidence -- [run id]
- scan/build/test scripts are agreed in package.json; never claim commands exist until created.

## Definition of done
A feature is complete only when validated, tested, rendered with real or explicitly marked sample data, documented and not weakening gate or safety. Before calling integration complete, show one real target PR fix routed through Tirion, verified candidate SHA and Sonar evidence, actual Omega checkpointing and restart, honest report. Before submission, complete a genuine six-plus-hour uninterrupted run during contest, separately document crash test, passing NIGHTWATCH main gate, a demo under 180 seconds, feedback form, public repo. Mock outcomes cannot count. Preserve exact links and real measurement denominators. If a capability remains unsupported, state it and demonstrate the safe fallback rather than inventing success.

## Time management
The six-hour run is the critical path. Get preflight and golden path working, start it early, then polish a separate dev copy without touching the running version. Avoid expansion into incident response, dependencies, docs drift, multiple languages, billing, team accounts, production deployments, vector databases, or fancy agent chat. Report a blocker within minutes; prioritize actual gates and durable execution. All P1/P2 features may be cut. Never sacrifice an eligibility item for aesthetics.

## Answers and progress
Be concise with the operator, concrete in files. Before risky actions say exactly what will change and request authorization. After each stage, show changed paths, commands actually executed, test results or errors, blockers and next milestone. Do not let an implementation report invent metrics. Use real URLs and actual SHA/analysis IDs. Record architecture deviations in docs/ADR. No generic "all done" unless acceptance tests and evidence prove it.
