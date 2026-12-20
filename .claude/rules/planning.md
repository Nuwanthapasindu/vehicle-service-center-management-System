---
description: Feature planning workflow — interview before proposing a plan
---

# Feature Planning Workflow

When scoping a new feature, or any change with more than one reasonable
approach, don't guess and produce a plan immediately. Use the
AskUserQuestion tool to interview first, then write the plan.

## When to ask
- The request could be implemented multiple structurally different ways
  (new table vs. reusing an existing one, sync vs. async, new route vs.
  extending an existing one).
- A requirement has a scope boundary that isn't stated ("add X" — does X
  need to work across branches, or just company-wide? does it need its
  own permission, or ride on an existing role?).
- The change touches billing/coins, tenancy, or the document pipeline —
  these have hard invariants (see `.claude/rules/db-architecture.md`) and
  a wrong assumption here is expensive to unwind later.
- An edge case has more than one defensible behavior (concurrent edit,
  a referenced row getting soft-deleted, a partial failure mid-flow).

## How to ask
- Use AskUserQuestion with concrete, mutually exclusive options and a
  short description of the tradeoff for each — not open-ended prose
  questions dumped in chat.
- If a genuinely reasonable default exists, offer it as one of the
  options rather than silently picking it and moving on.
- Ask the real open questions in one batch, not one at a time. Bias
  toward 3–5 focused questions over a single vague "anything else?"
- Don't ask about anything already answered in CLAUDE.md, the rule
  files, or `docs/` — check those first. Re-asking a settled convention
  wastes the person's time and signals the docs weren't actually read.

## After answering
- Only write the implementation plan after getting answers to the open
  questions above. State any remaining assumption explicitly in the plan
  itself rather than silently building on it.
- If an answer reopens something recorded as resolved in
  `docs/PROJECT_HANDOFF.md`, say so explicitly and confirm before
  proceeding — don't silently overwrite a settled decision.