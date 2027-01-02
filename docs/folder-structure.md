# Repository Structure

Status: architecture
Authority: Architecture-oriented map of current repository responsibilities
Related: [Architecture](architecture/README.md), [current implementation](status/current-implementation.md), [knowledge map](README.md)
Last reviewed: 2026-12-29

This map explains responsibilities rather than listing every generated or short-lived file.

```text
TravleBuddy/
├── src/
│   ├── app/                    Next.js App Router pages, layouts, route handlers
│   ├── components/             React presentation: auth/, keepsake/, landing/
│   ├── features/               One folder per service, plus the prototype's sample data
│   ├── use-cases/              What spans more than one service
│   ├── lib/                    Shared auth, database, environment and browser API calls
│   ├── types/                  Shared type declarations
│   ├── generated/prisma/       Generated client; never edit
│   ├── proxy.ts                Sign-in check before protected pages and /api/v1
│   └── instrumentation.ts      Validates the environment at server start
├── prisma/                     Schema, migrations, and their tests
├── e2e/                        Playwright tests
├── docs/                       Product, status, architecture, plans, operations, history
├── qa/                         Report-only QA system, feature states, scenarios, policies
├── .github/workflows/          Existing CI, QA and migration automation
├── scripts/                    changed-checks.sh, design checks, sample travellers, model evaluation
└── public/                     Static web assets
```

## Application layer

`src/app` owns routing and server entry points. The pages are the landing page, `/login`, `/questions`, `/home`, `/profile`, `/trips/new`, a trip (`/trips/{id}`) with its brief, and the `/prototype` pages. The `/api/v1` route handlers must remain thin: authenticate, validate, call a use case or service, and serialize a bounded DTO ([HTTP API](api/v1.md)).

`src/components/keepsake` holds the signed-in screens, `src/components/landing` the landing page, and `src/components/auth` the sign-in and sign-out controls.

## Domain and infrastructure layer

`src/features` holds one folder per service (`conversation` and `planning` together are Conversation), each with its own tables and a public surface in `index.ts` and `contracts.ts` ([service borders](architecture/service-borders.md)). Identity is in `src/lib/auth*.ts` and `src/lib/authorization*.ts`. `src/features/prototype` is sample data for the prototype pages, not a service. `src/use-cases` holds what spans more than one service.

`src/lib` contains shared infrastructure: Prisma access, Auth.js integration and environment checks. The place provider's adapters live in `src/features/places`; a provider's reply shapes must not leak into what the pages receive.

## Data layer

`prisma/schema.prisma` defines durable application state. `prisma/migrations` is append-only deployment history. Migrations are applied only through the protected workflow or an explicitly authorized local procedure against the intended database.

## Documentation and QA

`docs/README.md` routes product and engineering knowledge. `docs/history` is non-authoritative. `qa/README.md` controls report-only verification, while `qa/feature-states.json` is the machine-readable feature-state authority. Generated `qa-results` evidence is run-owned and gitignored.

## Generated and secret material

Do not manually edit generated Prisma/client output or track `.env` files, credentials, QA receipts containing secrets, browser session data, or provider raw metadata. See [operating constraints](operating-constraints.md) for the fixed branch/database/deployment topology.
