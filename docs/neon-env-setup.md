# Neon Environment Setup

Status: operational
Authority: Database connection roles and secret-safe use of the existing Neon topology
Related: [Operating constraints](operating-constraints.md), [developer finish guide](developer-finish-guide.md), [knowledge map](README.md)
Last reviewed: 2026-12-29

TravleBuddy already has an authorized QA database and a production database. Reuse them. Do not create a Neon project, branch, clone, disposable cloud database, or automatic preview database unless the developer explicitly approves that specific topology change.

## Connection roles

| Use                                                   | Role                                      | Connection type | Variable                             |
| ----------------------------------------------------- | ----------------------------------------- | --------------- | ------------------------------------ |
| Vercel QA runtime                                     | `qa_app`                                  | Pooled          | `DATABASE_URL`                       |
| Protected QA migrations                               | `qa_migrator`                             | Direct          | GitHub environment `QA_DIRECT_URL`   |
| Protected QA verification where Prisma expects pooled | `qa_migrator` or workflow-defined QA role | Pooled          | GitHub environment `QA_DATABASE_URL` |
| Production Vercel runtime                             | production application role               | Pooled          | production `DATABASE_URL`            |
| Protected production migration                        | authorized migration owner                | Direct          | protected workflow only              |

The pooled host commonly contains `-pooler`. Prisma migration commands need a direct connection; serverless application traffic should use the pooled connection. Do not grant migration ownership to the runtime application role merely to simplify setup.

## Existing environments

- **Local development:** one gitignored `.env` (see `.env.example`). `DATABASE_URL`/`DIRECT_URL` point at the Neon `development` branch, which the app and the Prisma command line use by default. `QA_*` and `PROD_*` hold the QA and production addresses; only `DB_TARGET=qa` or `DB_TARGET=prod` uses them, on a Prisma command (`prisma.config.ts`) or on `npm run trace:requests` ([answering a trace request](answering-trace-requests.md)). There is no `.env.local`.
- **QA Vercel target:** use only the existing QA pooled URL and QA-scoped Auth/provider values.
- **GitHub `qa-migrations` environment:** stores `QA_DATABASE_URL`, `QA_DIRECT_URL`, the credential-free QA fingerprint, and required authorization metadata.
- **Production:** production credentials remain production-scoped and never enter QA configuration.

Never paste connection strings into documentation, chat, screenshots, commits, logs, or evidence. A database fingerprint is a one-way credential-free identity value; it is safe to compare but cannot be used to connect.

## Protected migrations

1. Freeze the exact `qa` commit. The workflow's default migration head is the newest folder under `prisma/migrations`; a unit test fails when a new migration doesn't move it.
2. Confirm the credential-free QA fingerprint differs from production and matches the protected environment value.
3. Confirm the expected migration head and zero failed migrations.
4. Obtain explicit authorization for that full commit SHA.
5. Dispatch `.github/workflows/qa-migrations.yml`.
6. Inspect preflight, deploy/no-op, postflight, and empty-diff evidence.

The protected QA migration workflow has already certified commit `e6e74c65fe3c2d5377eeeee1a67c90675d21ad60`. Migrations added since then need their own authorized run. A documentation-only commit does not add a migration.

Use `npm run prisma:validate` and `npm run prisma:generate` freely; they do not deploy schema changes. Without `DB_TARGET`, `prisma migrate deploy` changes only the development database. Do not use `prisma migrate dev`: it creates a temporary shadow database, which the operating constraints do not allow. Never run them with `DB_TARGET=qa` or `DB_TARGET=prod` until the exact database and authorization are confirmed.

## How a schema change moves

Schema changes move up as migration files in Git; data never moves up.

1. **Development:** edit `prisma/schema.prisma`. Write the migration with `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > prisma/migrations/<timestamp>_<change>/migration.sql`, read it, then apply it with `npx prisma migrate deploy` and run `npx prisma generate`. The diff compares the development database with the schema, so no shadow database is needed.
2. **QA:** commit and push to the milestone branch. When the developer asks for the QA preview or gate, update `qa` from it, then apply it to QA with the protected workflow above (or `DB_TARGET=qa npx prisma migrate deploy` once authorized).
3. **Production:** before merging the milestone branch into `main`, run `DB_TARGET=prod npx prisma migrate status`, get approval, run `DB_TARGET=prod npx prisma migrate deploy`, then merge. The Vercel build never applies migrations.

The three branches differ: `production` is the default root branch; `development` is a child of it (forked 2026-05-24, so "reset from parent" would replace its data with a copy of production's, real accounts included); `QA` is a separate schema-only root branch holding test data only, so it cannot be reset from production. The Neon Free plan has no protected branches; its restore window is 6 hours. Neon archives idle branches, so the first connection after a quiet spell can fail with P1001; retry once.
