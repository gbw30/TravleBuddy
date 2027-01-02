# Service borders: how to work with them

Status: architecture
Authority: Working rules for the service borders set by ADR-008 and ADR-010
Related: [ADR-008](adr-008-modular-services-in-one-deployment.md), [ADR-010](adr-010-service-borders-by-shrinking-exceptions.md), [architecture overview](README.md)
Last reviewed: 2026-12-29

TravleBuddy is one deployment divided into eight services. Each service owns its code and its database tables. This page says where the rules live, what they allow, and what to do when a check fails.

## Where things are

| File                               | What it holds                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `service-map.json`                 | The source of truth: each service's folders and tables, and every foreign key that crosses a border. |
| `eslint.borders.mjs`               | Builds the lint rules from the map and the Prisma schema.                                            |
| `eslint-suppressions.json`         | The known exceptions: old code that still breaks a rule. It may only shrink.                         |
| `prisma/service-ownership.test.ts` | Tests that every table has one owner and that the foreign-key list is complete.                      |

## The services

| Service         | Code                                                 | Tables                                                                                           |
| --------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Identity        | `src/lib/auth*.ts`, `src/lib/authorization*.ts`      | User, Account, Session, VerificationToken                                                        |
| Trips           | `src/features/trips`                                 | Trip, TripDestination, FixedCommitment                                                           |
| Conversation    | `src/features/conversation`, `src/features/planning` | PlanningMutation, Conversation, ConversationMessage, AiUsage, WordingRecord                      |
| Memory          | `src/features/memory`                                | TripProfile, Profile, ProfileEntry, ProfileNote, ProfileHistory, ForgottenEvidence, TraceRequest |
| Places          | `src/features/places`                                | AddressLookup, CityLookup, Place, PlaceFetch, ProviderCall                                       |
| Recommendations | `src/features/recommendations`                       | CardEvent                                                                                        |
| Itinerary       | `src/features/itinerary`                             | Plan, PlanVersion                                                                                |
| Fair use        | `src/features/fair-use`                              | FairUseCount                                                                                     |

`service-map.json` wins if this table and the map disagree. The earlier planner's code was removed on 2026-11-18, and its 15 tables were dropped by the migration `20261119150000_drop_earlier_planner`.

## The rules

1. **Import a service only through its interface.** A service folder exposes two files:
   - `index.ts`: the functions other server code may call.
   - `contracts.ts`: types, schemas and constants that are safe in the browser. It must not import server code.

   From outside the service, `@/features/trips` and `@/features/trips/contracts` are allowed. `@/features/trips/queries` is not. Use the `@/` alias for every import that crosses a service border.

2. **Only the owning service queries a table.** `tx.trip.findMany()` is allowed inside the Trips service and nowhere else. Pages, routes and other services ask through the interface.

3. **No joins into another service's tables.** A service does not `include` or `select` a relation that leads to a table it does not own. It asks the other service.

4. **Work that spans services is a use case** in `src/use-cases`. It calls each service's interface and may pass one transaction through those calls. Every use case that shares a transaction is listed below.

5. **The browser talks to HTTP routes.** Client components import `contracts.ts` for types and call a route. They never import `index.ts`.

Test files are exempt from the lint rules, so a test may set up or inspect any table.

## Use cases that share a transaction

A shared transaction is the part that needs rework when a service moves out (ADR-008). Keep this list complete.

| Use case                         | Services                                                | What shares the transaction                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/use-cases/trip-action.ts`   | Trips, Conversation                                     | A change to a trip and its entry in the replay ledger, with the revision check. The transaction first locks the trip's row, and reads the trip with it, so two changes to one trip go one after the other; at most five are open at once. An earlier result is read beside the start. For a plan change, a build and a turn, that first read also refuses an archived trip.                                                                                                                                                 |
| `src/use-cases/plan.ts`          | Trips, Itinerary, Places, Recommendations, Conversation | A change to a plan: the new plan version and the ledger entry. A pick or a save for later also records its card event (Recommendations). Undo also writes back the trip facts the facts save it undoes changed, those the traveller has not changed again since. Removing a place the traveller added (`removeTripPlace`) deletes its Places row, and reopens it in the traveller's other trips holding it: their plan versions, a message in each, and their revisions. Places are otherwise read outside the transaction. |
| `src/use-cases/conversation.ts`  | Trips, Memory, Itinerary, Conversation                  | One turn of the conversation: the change it leads to (trip facts, a fixed commitment, a taste answer or a skipped question), the messages said, and the ledger entry. A change of facts, or the pace answer, also reads the plan and writes the plan version that moves the picks it displaces, through `facts-change.ts`. The AI model and the city lookup are read outside the transaction.                                                                                                                               |
| `src/use-cases/save-brief.ts`    | Trips, Memory, Itinerary, Conversation                  | One save of the trip brief: the trip's facts, its taste answers for this trip, the "anything else" box, the plan version that moves the picks the new facts or pace displace (through `facts-change.ts`), the message that names them in guided planning, and the ledger entry.                                                                                                                                                                                                                                             |
| `src/use-cases/facts-change.ts`  | Trips, Itinerary, Conversation                          | One save of the facts form under the plan (`saveFacts`): the trip's facts, the plan read before them and the plan version that moves the picks they displace, the message that names them in guided planning, and the ledger entry. Its parts also run inside the transactions of `conversation.ts` and `save-brief.ts`.                                                                                                                                                                                                    |
| `src/use-cases/build.ts`         | Trips, Itinerary, Conversation                          | One day of a Quick plan build: the new plan version, the build's progress and the ledger entry. The day is worked out before the transaction, because it reads places and may ask the place provider.                                                                                                                                                                                                                                                                                                                       |
| `src/use-cases/planning-mode.ts` | Trips, Memory, Conversation                             | A change of the way a trip is planned: the trip's mode, and the words of the brief's "anything else" box put into the thread when the traveller turns to the conversation.                                                                                                                                                                                                                                                                                                                                                  |

`src/use-cases/start-trip.ts` spans Places and Trips without a shared transaction: it looks the cities up first and then saves the trip. `src/use-cases/add-commitment.ts` and `src/use-cases/update-commitment.ts` do the same for a ticket added or saved again: they look up an end that is new, or whose zone is still unknown, first, and then save the change through `trip-action.ts`. All three find a zone with `src/use-cases/ticket-zones.ts`.

The replay ledger (`src/features/planning/mutation.ts`, Conversation) locks the trip's row as the first step of its transaction, through the Trips service's `lockTripForAction`, which also answers the trip's status and revision. It moves the revision through `advanceTripRevision`, only while it is still the one the request names. Every change to a trip takes that lock before it writes anything else, or two changes at once wait for each other: a deadlock. A change that may write to more trips of the traveller names them, and they are locked with it in the order of their ids. That is the revision check every row above names. For a plan action, a build and a conversation turn the lock is also the check that the trip may be changed: it cannot be archived meanwhile.

No exception is left: `eslint-suppressions.json` has been empty since 2026-11-19.

## When a check fails

- **"import is restricted":** import from the service's `index.ts` or `contracts.ts`. If what you need is not exported, add it to that file on purpose. An interface is a short list, so prefer one function that answers the question over exposing internals.
- **"This table belongs to the ... service":** move the query into the owning service and call it through the interface.
- **"This joins into another service's table":** fetch that data through the other service's interface.
- **"There are suppressions left that do not occur anymore":** you fixed an old exception. Run `npx eslint --prune-suppressions` and commit the smaller `eslint-suppressions.json`.
- **A table has no owner, or the foreign-key list differs:** update `service-map.json`. A new foreign key across a border is a new cost of moving a service out, so add one only on purpose.

When you move or rename a file that has exceptions, rename its key in `eslint-suppressions.json`; the count must stay the same.

Never add an entry to `eslint-suppressions.json`, and never run `eslint --suppress-all` or `--suppress-rule`. New code has no exceptions.

## Adding a table or a service

1. Add the model to `prisma/schema.prisma` and to its owner's `tables` in `service-map.json`.
2. Run `npm run test -- prisma/service-ownership.test.ts`. If it reports a new cross-border foreign key, either keep the key inside one service or add the reported line to `crossBorderForeignKeys`.
3. For a new service, add an entry to `service-map.json` with its folder and tables, and give the folder an `index.ts`.

## Known limits

- The join rule matches relation names, not types. A relation name used both inside and across a border is not checked.
- Raw SQL (`$queryRaw`, `$executeRaw`) is not checked. Keep raw SQL inside the service that owns every table it touches.
- Identity lives in single files under `src/lib`, so its import rule is not enforced; its table rule is.
