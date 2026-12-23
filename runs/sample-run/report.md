# NIGHTWATCH shift report: sample-run

Mode: **sample**. This is not evidence of a real run.

| Measure | Value |
|---|---|
| First event | 2026-12-23T17:54:02.026Z |
| Last event | 2026-12-23T17:54:02.626Z |
| Span | 0 minutes |
| Heartbeats | 2 |
| Largest gap between events | 0 minutes |
| Resumed after a stop | 0 time(s) |
| Ready for review | 0 of 2 task(s) |

| Status | Tasks |
|---|---|
| WAITING_GATE | 1 |
| DENIED | 1 |

## PR #1: Add a discount to the total

- Status: **WAITING_GATE** after 1 attempt(s)
- Source head: `551f257faf534b3a3ada676a2f4f59a4c8a7eeec`
- Failed checks: test
- Worker: sample-scripted (not Tirion), completed
- Candidate: sample://pull/3 at `aadec70a3627162f0685331ba53baebdbd86417f`
- Readiness: **unknown**, last checked 2026-12-23T17:54:02.623Z
  - not_live: sample data is never marked ready
- External effects: 4 confirmed, 0 unconfirmed

## PR #2: Run CI on every branch

- Status: **DENIED** after 1 attempt(s)
- Source head: `b8c96d14a188218029734716b437d2e3ca562141`
- Failed checks: test
- External effects: 0 confirmed, 0 unconfirmed
