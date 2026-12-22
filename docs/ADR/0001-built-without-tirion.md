# ADR 0001: the implementation was written by Claude Code, not Tirion

Date: 2026-12-23 (IST). Status: accepted by the operator, who asked for the work to continue
without a model key.

## Context

`CLAUDE.md` and the hackathon rules make Tirion the primary implementation agent. Tirion was
installed in the cloud session but had no model provider. An Anthropic API key cannot be stored
there as a protected network secret.

## Decision

Claude Code wrote the product code and tests directly. Every such commit says so.

## Consequences

- The "Tirion is the main build tool" requirement is **not met** by this code. It must not be
  described as Tirion's work.
- The runtime rule still holds: repairs come only from the real Tirion worker. The scripted
  worker exists for sample mode, names itself "not Tirion", and sample data is never "ready".
- To meet the build requirement, Tirion would have to build the product itself, for example
  from an empty tree using `docs/TIRION_PROMPTS.md`.
