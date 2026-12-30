# Developer Finish Guide

Status: operational
Authority: Ordered credentialed deployment, migration, and evidence handoff procedure
Related: [Knowledge map](README.md), [current implementation](status/current-implementation.md), [operating constraints](operating-constraints.md), [active roadmap](roadmap.md)
Last reviewed: 2026-12-29

This guide contains the credentialed and environment-backed work that Codex did
not perform. Complete the sections in order. Do not deploy different commits to
the web and worker, and do not run a migration until the database fingerprint
has been proven isolated from production.

Migration head of the 2026-08 certification:

```text
20260806070000_database_generated_uuid_defaults
```

Protected QA migration certification completed successfully for commit
`e6e74c65fe3c2d5377eeeee1a67c90675d21ad60`. Keep the protected procedure below
as the reusable exact-commit release process; do not describe that certification
as pending. Later schema-changing commits require their own authorized run.

> **Note (2026-12-29).** Parts of this guide describe the earlier planner, removed on 2026-11-18: the worker, the job queue, live Google Places and the adaptive demonstration. Those parts are marked. The migration head above is the one certified in 2026-08; read the current one from `prisma/migrations`.

## Fixed topology for this guide

Follow [the standing operating constraints](./operating-constraints.md).
Specifically:

- Build on the milestone branch and merge it into `main` by pull request. Update
  `qa` from it only when the developer asks for the QA preview or gate.
- Use the existing authorized QA and production databases; do not create a new
  Neon branch, database, or clone.
- Use the existing Vercel project, QA preview target, and production target; do
  not create another preview or project.
- Do not provision Render or another worker host.
- Existing CI's temporary PostgreSQL service may continue to run as currently
  configured.

If an existing resource is unavailable or unsafe, stop and request direction.
Do not create a replacement as an implicit workaround.

## 0. Freeze one release candidate

From the repository root:

```powershell
git status --short
git add --all
git commit -m "<subject>"
$ReleaseBranch = git branch --show-current
$ReleaseCommit = git rev-parse HEAD
$RemoteCommit = git ls-remote origin "refs/heads/$ReleaseBranch" |
  ForEach-Object { ($_ -split "`t")[0] }
$MigrationHead = (Get-ChildItem prisma/migrations -Directory |
  Sort-Object Name |
  Select-Object -Last 1).Name
$ReleaseCommit
$RemoteCommit
$MigrationHead
```

Push the branch if `$RemoteCommit` does not equal `$ReleaseCommit`, then repeat
the checks:

```powershell
git push origin $ReleaseBranch
```

Stop unless:

- The working tree is clean.
- `$ReleaseCommit` is a full 40-character SHA.
- `$RemoteCommit` equals `$ReleaseCommit`.
- `$MigrationHead` is the newest folder under `prisma/migrations`.

Record these values in the release evidence template under `docs/demo/`.

## 1. Prepare and migrate the isolated QA database

1. Select the existing authorized PostgreSQL/Neon QA database. Confirm that it
   is not production and contains no production data. If it is unavailable or
   cannot be proven isolated, stop; do not create another database.
2. Obtain its pooled and direct URLs. Keep them in the protected local names
   `QA_DATABASE_URL` and `QA_DIRECT_URL`. For a local Prisma command, map those
   values into the runtime names `DATABASE_URL` and `DIRECT_URL`; the GitHub
   workflows perform the same mapping from environment secrets.
3. Set the QA safety variables locally without committing them:

   ```powershell
   $env:QA_TARGET = "preview"
   $env:QA_ALLOW_WRITES = "true"
   $env:QA_BASE_URL = "https://YOUR-QA-PREVIEW.example"
   $env:QA_RUN_ID = "migration-preflight-$ReleaseCommit"
   $env:DATABASE_URL = $env:QA_DATABASE_URL
   $env:DIRECT_URL = $env:QA_DIRECT_URL
   ```

4. Generate the credential-free fingerprint:

   ```powershell
   $QaFingerprint = npm run --silent qa:fingerprint
   $QaFingerprint
   ```

5. Compare `$QaFingerprint` with the separately recorded production
   fingerprint. Stop if they match or if the production fingerprint is
   unknown. Set:

   ```powershell
   $env:QA_DATABASE_FINGERPRINT = $QaFingerprint
   $env:QA_PRODUCTION_DATABASE_FINGERPRINT = "KNOWN_PRODUCTION_FINGERPRINT"
   ```

6. In GitHub, protect the `qa-migrations` environment with an approval rule.
   Add environment secrets `QA_DATABASE_URL`, `QA_DIRECT_URL`, and
   `PRODUCTION_DATABASE_FINGERPRINT`. The first two must identify the same QA
   database.
7. Open **Actions → QA - Protected Migrations → Run workflow**. Choose
   `$ReleaseBranch` for **Use workflow from** and enter:

   ```text
   commit_sha:          <ReleaseCommit>
   branch:              <ReleaseBranch>
   qa_origin:           <exact protected QA origin>
   database_fingerprint:<QaFingerprint>
   migration_head:      <MigrationHead>
   confirmation:        MIGRATE QA <QaFingerprint> TO <MigrationHead>
   ```

   Equivalent GitHub CLI invocation:

   ```powershell
   gh workflow run qa-migrations.yml --ref $ReleaseBranch `
     -f commit_sha=$ReleaseCommit `
     -f branch=$ReleaseBranch `
     -f qa_origin=$env:QA_BASE_URL `
     -f database_fingerprint=$QaFingerprint `
     -f migration_head=$MigrationHead `
     -f "confirmation=MIGRATE QA $QaFingerprint TO $MigrationHead"
   ```

8. Approve the protected environment only after reviewing all inputs.
9. Download the `qa-migration-*` artifact. Preserve:
   - Preflight JSON receipt.
   - Sanitized pre-deploy status.
   - Sanitized deploy log.
   - Postflight JSON receipt.
   - Clean post-deploy status.
   - Empty database-to-schema diff.

10. Stop on any failed step. Do not manually mark a migration applied and do not
    automatically roll back a partially applied migration.

The workflow is the sole authorized migration writer. QA agents must never run
migrations.

## 2. Optionally configure Google Cloud Places

> **Not in the product.** Places come from OpenStreetMap or from sample places; Google is not behind the place adapter ([ADR-009](architecture/adr-009-place-data-provider.md)). There is nothing to configure. Keep `PLACE_PROVIDER_MODE=mock` and `QA_PROVIDER_MODE=mock` for automated tests and QA.

## 3. Run the free-first standalone worker

> **Removed on 2026-11-18.** The standalone worker belonged to the earlier planner and was removed with it; `npm run worker:start` no longer exists. Nothing in the product runs in the background now. The unused `render.yaml` template still names that command.

## 4. Configure and deploy Vercel

1. In the existing Vercel project, update the existing QA Preview and
   Production variable sets. Do not create another project, preview branch, or
   preview environment. At minimum, configure:

   ```text
   DATABASE_URL
   AUTH_SECRET
   AUTH_GOOGLE_ID
   AUTH_GOOGLE_SECRET
   PLACE_PROVIDER_MODE      # mock in Preview/QA, unset in Production
   QA_PROVIDER_MODE         # mock only in Preview/QA, omit in Production
   AI_MODE                  # off for QA
   ANTHROPIC_API_KEY        # only where the AI model is authorized
   AI_WORDING               # optional
   AI_MONTHLY_CAP_USD       # optional
   PLACE_DAILY_REQUEST_CAP  # optional
   PLACES_USER_AGENT        # optional
   ```

2. Preview must use the isolated migrated QA database. Production must use its
   production database. Never share Preview write credentials with Production.
   Vercel scopes variables by environment; see [Vercel environment
   variables](https://vercel.com/docs/environment-variables).
3. Leave `AUTH_URL` unset when Auth.js can infer the deployment host, or set it
   to the exact environment origin. If using
   `AUTH_REDIRECT_PROXY_URL`, configure the documented stable production auth
   route.
4. In Google OAuth, verify the exact authorized origins and callback URIs:

   ```text
   https://<preview-or-proxy-origin>/api/auth/callback/google
   https://<production-origin>/api/auth/callback/google
   ```

5. Redeploy the existing QA preview target from the full `$ReleaseCommit`; do
   not create a parallel preview target. Pin and record the exact Git SHA; see
   [deploying Git repositories](https://vercel.com/docs/git#creating-a-deployment-from-a-git-reference).
6. Confirm the deployment details show `$ReleaseCommit`, then run an OAuth smoke
   and an ownership-negative API smoke.
7. `DIRECT_URL` is not required by the
   running Vercel application; keep it only for protected migration and
   integration commands.
8. Keep the preview deployed for release QA. Do not promote it to production
   yet.

## 5. Apply Figma styling without changing behavior

> **Done differently.** The design was built directly in code (`src/components/keepsake`, `src/components/landing`); the panel this section named was removed. Check design changes with `npm run quality:design` (see `scripts/design-checks`).

## 6. Run release QA on the exact preview commit

1. Export the safe QA environment:

   ```powershell
   $env:QA_TARGET = "preview"
   $env:QA_BASE_URL = "https://EXACT-PREVIEW-URL"
   $env:QA_RUN_ID = "release-$ReleaseCommit"
   $env:QA_ALLOW_WRITES = "true"
   $env:QA_DATABASE_FINGERPRINT = $QaFingerprint
   $env:QA_PROVIDER_MODE = "mock"
   $env:QA_RUN_TYPE = "release"
   $env:QA_ACTIVE_STAGE = "current"
   ```

2. Run deterministic verification and context generation:

   ```powershell
   npm ci
   npm audit --omit=dev
   npx playwright install chromium firefox webkit
   npm run qa:gate
   npm run qa:e2e:nightly
   npm run qa:context
   ```

   The manual release workflow reuses the existing `qa-preview` GitHub
   environment; do not create a separate `qa-release` environment.

   On 2026-08-06, the developer temporarily accepted and chose to track two
   upstream audit chains in the installed dependency graph: Prisma via
   `fast-uri`, and Next.js via optional `sharp`. `npm audit --omit=dev` reports
   no available fix for either chain. On 2026-08-06 TravleBuddy did not use
   `next/image` or the Image Optimization API; it does now. Before production promotion, check for official
   patched Prisma and Next.js releases, update only through supported versions,
   rerun this entire section, and retain the audit output. Do not force
   unsupported transitive overrides.

3. From `qa-results/$env:QA_RUN_ID/context/agents/`, give each direct QA agent
   only its generated context bundle and `qa/context/shared-policy.md`.
4. Run the required direct-agent waves; agents are report-only and may not fix
   tracked code:

   ```text
   Wave 1: qa_baseline, qa_journeys, qa_constraints
   Wave 2: qa_security_concurrency, qa_resilience_production
   ```

5. Validate their reports:

   ```powershell
   npm run qa:reports:validate
   ```

6. Give the compact summary and indexed primary evidence to `qa_auditor`.
   Accept only `PASS`; `FAIL` requires a separate fix task and a new exact
   commit, migration/deployment review, and QA run. `BLOCKED` requires resolving
   the missing environment evidence, never weakening a gate.
7. Optionally dispatch **QA - Release** with:

   ```text
   commit_sha=<ReleaseCommit>
   preview_url=<exact preview URL>
   active_stage=current
   google_oauth_evidence=<durable evidence reference>
   run_codex_audit=false
   ```

8. Promote only the exact preview commit that received a passing auditor
   verdict. If any source, environment contract, or migration changes, begin
   again from section 0.

## 7. Package the portfolio evidence

> **Removed on 2026-11-18.** The demonstration in `docs/demo/` belongs to the earlier planner and can no longer be run. The portfolio recording is part of Milestone 8 of the [roadmap](roadmap.md).

Record measured values only, and do not put a metric on a resume until its raw evidence, sample method and exact commit are saved.

## Completion checklist

The external handoff is complete only when:

- QA and production database identities are proven distinct.
- The protected migration receipt is clean at the exact migration head.
- Vercel deploys the passing commit.
- OAuth configuration and every key are restricted and secret.
- The release auditor returns `PASS`.
- Portfolio evidence names the exact commit and contains no invented metrics.
