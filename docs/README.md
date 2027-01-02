# TravleBuddy Knowledge Base

Status: operational
Authority: Documentation navigation, precedence, and retrieval rules
Related: [Product vision](product-vision.md), [PRD](prd.md), [target requirements](requirements.md), [current implementation](status/current-implementation.md), [active roadmap](roadmap.md)
Last reviewed: 2027-01-02

TravleBuddy documentation separates three kinds of truth that must not be mixed:

1. **Target product** — [product-vision.md](product-vision.md) says why, [prd.md](prd.md) describes the behaviour in detail, and [requirements.md](requirements.md) lists the numbered requirements. Where they disagree, requirements win, then the PRD, then the vision.
2. **Current implementation** — code, schema, migrations, and tests are executable truth; [current-implementation.md](status/current-implementation.md) summarizes that evidence.
3. **Delivery plan** — [roadmap.md](roadmap.md) orders the work from the current implementation toward the target.

## Precedence

When documents disagree, use this order:

1. `AGENTS.md` for agent operation and safety.
2. This knowledge map for documentation routing.
3. [Canonical product requirements](requirements.md), then the [PRD](prd.md), then the [product vision](product-vision.md), for target behavior.
4. [Architecture overview](architecture/README.md) and accepted ADRs for system boundaries and decisions; [service borders](architecture/service-borders.md) for the working rules; [HTTP API version 1](api/v1.md) for the routes.
5. Code, Prisma schema, migrations, and tests for implemented behavior.
6. [Current implementation status](status/current-implementation.md) as the maintained human summary.
7. [Active roadmap](roadmap.md) for milestone order.
8. [Conversational planning stages](conversational-planning/README.md) as engineering reference only; the roadmap of 2026-11-12 replaced their delivery order.
9. [QA documentation](../qa/README.md) for verification behavior.
10. [History](history/README.md) only for implementation rationale and evidence from earlier periods.

Operational constraints in `AGENTS.md` and [operating-constraints.md](operating-constraints.md) remain binding even when a product or stage document describes infrastructure that is not authorized.

## Status vocabulary

| Status             | Meaning                                                              |
| ------------------ | -------------------------------------------------------------------- |
| `canonical-target` | Controls intended final product behavior, not implementation claims. |
| `architecture`     | Controls system boundaries or records an accepted decision.          |
| `current-state`    | Summarizes evidence-backed repository and deployment reality.        |
| `active-roadmap`   | Controls milestone order.                                            |
| `stage-plan`       | Defines scoped implementation intent and exit criteria.              |
| `operational`      | Controls setup, deployment, QA, or agent procedure.                  |
| `historical`       | Preserved context that cannot override active sources.               |

## Retrieval recipes

| Task                                              | Read in this order                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Product feature                                   | Vision → PRD → target requirements → current status → relevant code/tests                                          |
| Architecture change                               | Target requirements → architecture index → relevant ADR → current code                                             |
| Any screen, page, look, motion or wording (UI/UX) | [Design principles](design/principles.md) → PRD 15 → TB-DSN and TB-LND → the screen on the running site → its code |
| Conversational planning                           | Target requirements → current status → conversational README → current code                                        |
| Recommendations/providers                         | Target recommendation requirements → ADR-009 → `src/features/places` and `src/features/recommendations` → QA state |
| Scheduling/timezones                              | Target logistics/time requirements → current status → `src/features/itinerary`                                     |
| Speed of planning                                 | Current status → roadmap, Milestone 10 → `src/use-cases/plan.ts` and `src/features/itinerary`                      |
| Full or release QA                                | `qa/README.md` → generated run context → shared policy                                                             |
| Infrastructure/deployment                         | Operating constraints → developer finish/setup guide                                                               |
| Answering a traveller's trace request             | [Answering a trace request](answering-trace-requests.md)                                                           |

Never infer implementation from a target requirement, permanent scope from a staged limitation, or current authority from a historical document. Inspect executable evidence before asserting current behavior.

## Every document

This is the one entry to the documentation. Every folder has a `README.md` that lists what is in it, and every document is at most two steps from here; `scripts/docs-map.test.ts` holds that, and that no link is dead.

**What the product is**

- [Product vision](product-vision.md): why it exists and what it must feel like
- [PRD](prd.md): how it behaves, in detail
- [Requirements](requirements.md): the numbered statements that win
- [Decisions of the developer](decisions.md): date, words, and what each one changed
- [Ideas for later](ideas-for-later.md): named, not decided, not planned

**Where it stands**

- [Status](status/README.md): [current implementation](status/current-implementation.md)
- [Roadmap](roadmap.md): the milestones and their order
- [Quality](quality/README.md): each requirement with its evidence, the sample travellers, the design checks, the two evaluations of the model

**How it is built**

- [Architecture](architecture/README.md): boundaries, service borders and every recorded decision (ADR)
- [HTTP API](api/README.md)
- [Repository structure](folder-structure.md)
- [Design](design/README.md): principles, prototype, and the mockups of November 2026 ([first](design/mockups-2026-11/README.md), [second](design/mockups-2026-11/v2/README.md))

**How it is run**

- [Operating constraints](operating-constraints.md): branches, databases, deployments
- [Developer finish guide](developer-finish-guide.md): the steps that need credentials
- [CI/CD guide](ci-cd-tutorial.md): the workflows
- [Sign-in and sign-ups](nextauth-setup.md)
- [Databases](neon-env-setup.md)
- [Answering a trace request](answering-trace-requests.md)
- [QA guide](../qa/README.md), with [the QA agents](../qa/docs/agent-system.md), [how their context is made](../qa/docs/context-refinements.md) and [their shared policy](../qa/context/shared-policy.md)
- Prompts of the QA workflows: [pull request](../.github/codex/prompts/pr-risk-review.md), [nightly](../.github/codex/prompts/nightly-qa-audit.md), [release](../.github/codex/prompts/release-qa-audit.md), [production](../.github/codex/prompts/production-risk-review.md)

**Outside this folder**

- [Repository overview and setup](../README.md)
- [Rules for agents](../AGENTS.md), which [CLAUDE.md](../CLAUDE.md) points to
- [Credits of the sample photographs](../public/prototype/photos/CREDITS.md)

**Records, not authority**

- [Plans and designs of past milestones](superpowers/README.md), with [all plans](superpowers/plans/README.md) and [all designs](superpowers/specs/README.md)
- [Conversational planning stages](conversational-planning/README.md)
- [Demonstration of the earlier planner](demo/README.md)
- [History](history/README.md), with the [phase records](history/phases/README.md)
- [Old address of the development plan](travlebuddy_agent_development_plan.md)
