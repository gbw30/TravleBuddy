# TravleBuddy Architecture

Status: architecture
Authority: Target/current system boundaries and accepted-decision index
Related: [Target requirements](../requirements.md), [current implementation](../status/current-implementation.md), [roadmap](../roadmap.md)
Last reviewed: 2026-12-29

## Architecture principles

The target product was redefined on 2026-11-12 ([PRD](../prd.md)). [ADR-008](adr-008-modular-services-in-one-deployment.md) sets the service borders. The earlier planner, its job queue and its worker were removed on 2026-11-18; this page describes what replaced them.

TravleBuddy is one Next.js application with Prisma/PostgreSQL persistence and Auth.js identity. PostgreSQL is the durable source of truth. Backend services own authorization, validation, state transitions, ranking and scheduling. The AI model and the place provider are bounded inputs: they may propose structured data, but validated backend logic decides what commits. Nothing runs in the background: every step finishes within one request and is saved.

It is divided into eight services (Identity, Trips, Conversation, Memory, Places, Recommendations, Itinerary and Fair use). Their folders and tables are listed in [service-borders.md](service-borders.md). What spans services is a use case in `src/use-cases`.

```mermaid
flowchart TD
    U["Traveller"] --> W["Pages"]
    W --> A["/api/v1 routes"]
    A --> F["Sign-in and fair use"]
    F --> C["Use cases"]
    C --> S["Services"]
    W -. "server rendering" .-> S
    S -. "bounded input" .-> AI["AI model"]
    S -. "bounded input" .-> P["OpenStreetMap or sample places"]
    S --> DB[("PostgreSQL authority")]
```

## A change to a trip

1. The client sends an action or a message with an operation ID and the expected revision ([HTTP API](../api/v1.md)).
2. The route checks authentication, the request limits and the body; the use case checks ownership and revision.
3. In a conversation turn the AI model may read a typed message into structured data. Without it, simple rules do.
4. One transaction writes the change, the ledger entry and the new revision. It commits completely or not at all.
5. A plan stores only choices, as append-only plan versions. Times, travel and flags are worked out again on each read.
6. A Quick plan build is made one day per request, so a reload continues where it stopped.

## Determinism and graceful degradation

Normalized inputs must produce stable ranking and scheduling. AI output never
bypasses validation, and provider data never becomes authoritative without
normalization. If the AI model or the place provider is unavailable, the product
reports the limitation and uses supported deterministic behavior; it does not
fabricate external results.

## Accepted ADRs

1. [ADR-001: Versioned planning state](adr-001-versioned-planning-state.md)
2. [ADR-002: PostgreSQL job queue](adr-002-postgresql-job-queue.md): its subject was removed on 2026-11-18
3. [ADR-003: Stale-result protection](adr-003-stale-result-protection.md)
4. [ADR-004: Resilient polling](adr-004-resilient-polling.md): its subject was removed on 2026-11-18
5. [ADR-005: Database-generated identifiers](adr-005-database-generated-identifiers.md)
6. [ADR-006: Hybrid adaptive commands](adr-006-hybrid-adaptive-commands.md): its subject was removed on 2026-11-18
7. [ADR-007: Adaptive replacement identity and affordability](adr-007-adaptive-replacement-identity-and-affordability.md): its subject was removed on 2026-11-18
8. [ADR-008: Modular services in one deployment](adr-008-modular-services-in-one-deployment.md)
9. [ADR-009: OpenStreetMap as the first place-data provider](adr-009-place-data-provider.md)
10. [ADR-010: Service borders are enforced now, with a shrinking list of exceptions](adr-010-service-borders-by-shrinking-exceptions.md)

Working rules for the borders, and what to do when a border check fails: [service-borders.md](service-borders.md).

Accepted ADRs record decisions at the time they were made. New architecture changes require a new or explicitly superseding decision; the index does not rewrite ADR history.
