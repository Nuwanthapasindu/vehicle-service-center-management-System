---
description: Git workflow rules for this project
---

# Git Workflow

## Attribution
Never include a "Co-Authored-By" trailer or a "Generated with Claude Code"
line in commit messages or PR descriptions.

## Committing
- Never run `git commit` proactively. Only commit when the user
  explicitly says so in that message (e.g. "commit this", "commit and
  push", "go ahead"). This overrides any general assumption that local
  commits are always safe to make unprompted — in this project, they
  are not.
- When work is done, leave changes in the working tree (staged or not)
  and summarize what's ready — don't stage/commit automatically.

## Pushing to GitHub
- Never run `git push` proactively. Only push when the user explicitly
  says so in that message (e.g. "push this", "push to GitHub", "go ahead").
- If changes are ready to push but no explicit instruction was given,
  say the commit is ready and wait — don't push "to be helpful."

## Commit Message Format
Use Conventional-Commits-style prefixes, imperative mood, no trailing period:

- feature: new functionality
- fix: bug fix
- chore: maintenance, dependency bumps, tooling — no prod code change
- docs: documentation only
- refactor: code change that isn't a fix or a feature
- style: formatting/whitespace, no logic change
- test: adding or fixing tests
- perf: performance improvement
- build: build system or dependency changes
- ci: CI/CD config changes

Format: `<prefix>: <short summary>`
Example: `feature: add invoice PDF export`
Example: `chore: bump prisma to 7.9.1`

Add a body only when the "why" isn't obvious from the diff — blank line,
then explanation, wrapped ~72 chars.