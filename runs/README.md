# Run logs

## What is here

`sample-run/` is a **sample** shift: real Git, SQLite and Omega, with stand-ins for GitHub,
SonarQube and the repair worker. Its `report.md` says so on the second line, and its span is
seconds, not hours. It shows the shape of the evidence NIGHTWATCH produces. It is **not**
evidence of a live run, and it must not be submitted as one.

Regenerate it at any time:

```bash
npm run demo:pull-the-plug
```

## What is not here

**There is no qualifying run log.** The hackathon asks for agents working on their own for at
least six hours. That has not happened, because:

- Tirion has no model provider, so no repair has ever been made by the real worker.
- No demo target repository is set up in GitHub or SonarQube Cloud.
- The cloud container this was built in is reclaimed when idle, so it cannot host the run.

A qualifying log can only be produced by actually running the shift for six hours on a machine
that stays awake, against real services. The steps are in
[the operator checklist](../docs/OPERATOR_CHECKLIST.md). Nothing in this folder should be
edited to look like that run.
