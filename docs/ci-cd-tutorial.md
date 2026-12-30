# TravleBuddy CI/CD Guide

Status: operational
Authority: Existing GitHub/Vercel integration flow and workflow responsibilities
Related: [Operating constraints](operating-constraints.md), [QA guide](../qa/README.md), [developer finish guide](developer-finish-guide.md), [knowledge map](README.md)
Last reviewed: 2026-12-29

TravleBuddy builds each roadmap milestone on its own branch ([operating constraints](operating-constraints.md)):

```text
milestone/<number>-<name>  ->  pull request to main  ->  main
```

Commit each piece straight to the milestone branch, naming the requirement IDs it covers. `qa` is the branch behind the QA preview and the protected QA workflows; update it only when the developer asks for the preview or the QA gate. Milestone branches are not deployed (`vercel.json`). Do not create other branches, parallel previews, extra Vercel projects, or deployment lanes.

## Workflow map

| Workflow                  | Trigger                                        | Purpose                                                                                                                           |
| ------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`                  | Pull request to `main`; push to `main` or `milestone/**` (documents-only pushes skipped) | The `Verify` job: Prisma validation/generation, lint, types, unit tests, and production build using non-secret placeholders. |
| `qa-pr.yml`               | Manual dispatch                                | Temporary PostgreSQL integration checks and critical Chromium journey; automatic PR QA is disabled.                         |
| `qa-migrations.yml`       | Manual dispatch                                | Protected exact-commit migration against the existing QA database after explicit authorization.                                   |
| `qa-nightly.yml`          | Manual dispatch                                | Extended QA when intentionally requested; not part of every edit loop.                                                            |
| `qa-release.yml`          | Manual dispatch                                | Release gate for an exact candidate.                                                                                              |
| `qa-production-smoke.yml` | Manual dispatch                                | Read-only production smoke verification.                                                                                          |

This split keeps ordinary development fast: local focused tests during edits, deterministic CI on push and at promotion, database/browser checks where they add real coverage, and expensive agentic/release work only when requested.

## Normal development flow

1. Confirm `git branch --show-current` is the milestone branch and the worktree contains no unrelated changes.
2. Make the scoped change.
3. Run `scripts/changed-checks.sh <base>`. It lints the changed files, type checks, runs the related tests, and names the slow checks the change needs (sample travellers, design checks, `@critical` browser tests). Run those too.
4. Commit and push the milestone branch.
5. When the milestone is done, run everything once: lint, types, all tests, build, sample travellers, design checks in all three browsers, and `@critical`.
6. Open the pull request into `main` and merge it together with the developer.
7. Run protected migration/release workflows only when the change or release procedure requires them.

## Secrets

Ordinary CI uses safe placeholders and must not need live cloud credentials. Store secrets only where execution needs them:

- local `.env` files for developer-only use (never committed);
- existing Vercel QA/production scopes for runtime values;
- existing protected GitHub environments for migrations, release QA, or read-only production checks.

Never bulk-copy production environment values into QA. Do not expose secrets with `NEXT_PUBLIC_`, logs, workflow output, screenshots, or artifacts. If a credential is committed, treat it as compromised and rotate it.

## Success signals

A workflow “ran successfully” only when the intended full SHA was checked, every required job is green, no job was silently skipped contrary to its trigger, artifacts/evidence belong to that SHA, and—in migration workflows—the fingerprint, migration head, failed-migration count, and schema diff satisfy the protected policy.

For report-only full/release QA, follow [the QA operator guide](../qa/README.md); a green deterministic workflow does not substitute for a required auditor verdict.
