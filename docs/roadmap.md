# TravleBuddy Active Roadmap

Status: active-roadmap
Authority: Ordered delivery milestones from the current implementation to the first version
Supersedes: The roadmap of 2026-08-09, whose milestones 1 to 7 are replaced by the order below
Related: [Product vision](product-vision.md), [PRD](prd.md), [requirements](requirements.md), [current implementation](status/current-implementation.md), [ADR-008](architecture/adr-008-modular-services-in-one-deployment.md)
Last reviewed: 2026-12-29

This roadmap orders the work toward the first version defined in the [PRD](prd.md). It builds on the existing codebase: sign-in, versioned plans, replay safety and the place-provider layer are kept. The screens and the planning flow are rebuilt.

Each milestone needs its own implementation plan before work starts. This document sets the order and the exit evidence only.

## Working constraints

- Build each milestone on its own branch, `milestone/<number>-<name>`, and merge it into `main` by pull request together with the developer. Use only the existing Neon databases and Vercel targets. See [operating constraints](operating-constraints.md).
- Nothing a traveller does may depend on a background worker (TB-SYS-08). None exists since 2026-11-18.
- Keep sample place data available for tests and offline demos at every stage.
- Do not begin a milestone until the previous one's exit evidence is recorded.
- These hold at every milestone and are rechecked at each exit: ownership and authentication (TB-ACC-01), replay safety (TB-SYS-05), all-or-nothing commits (TB-SYS-06), stale-write protection (TB-SYS-07), and an HTTP route for each new action (TB-SYS-04).
- From Milestone 3 on, the service-border exceptions list (`eslint-suppressions.json`) never grows, and shrinks wherever a milestone replaces code ([ADR-010](architecture/adr-010-service-borders-by-shrinking-exceptions.md)). Its count is part of each exit.
- Existing trips and data in the QA and production databases are test data and may be discarded. Old screens and tables are replaced outright, not migrated. The QA migration safety process still applies.

## What happens to earlier plans

- **The adaptive demonstration recording** (the former Milestone 1) is no longer a gate. The adaptive replacement logic is reused for "show me others" on a scheduled item, run inside the request instead of on the worker.
- **The [conversational planning pack](conversational-planning/README.md)** no longer sets the delivery order. Its engineering contracts for operation identifiers, revisions and replay remain a useful reference for Milestones 5 and 7.

## Milestone 0: Provider and cost check

Read Google's official price list and terms for places, photos, opening hours and routes, and the usage limits of the free OpenStreetMap services for places and routing. Decide which provider the first version runs on: Google if it fits the spending cap, otherwise OpenStreetMap with Google kept ready ([PRD 17](prd.md#17-ai-model-place-data-and-running-cost)). Confirm what place data may be saved under the chosen terms. The product owner sets spending caps on the provider accounts.

Exit evidence: a recorded decision with the figures and sources it rests on, and the caps in place.

## Milestone 1: Clickable prototype

Build the main screens in the agreed look with sample data and no back end, so the product owner can judge the look and the experience before the full build.

Screens: Home, starting a trip, the planning workspace (conversation, three cards with flip and closer look, live itinerary, shelf, fixed commitments), the Quick plan brief and its result report, and the profile page. Wide-screen and phone layouts. Cards are shown both with photos and with illustrations only.

Decisions to settle here: the closer look as enlarged card or overlay; how the itinerary is reached on a phone; the navigation layout.

Exit evidence: the product owner approves the prototype (TB-DSN-08, TB-DSN-09). Agreed colours, type and components are recorded for reuse.

## Milestone 2: Service borders

Apply [ADR-008](architecture/adr-008-modular-services-in-one-deployment.md) without changing behaviour: a table-ownership map that lists foreign keys crossing a border, and automated border checks. The database schema is not changed here.

By [ADR-010](architecture/adr-010-service-borders-by-shrinking-exceptions.md) the existing code is not reworked first. Its violations are recorded as exceptions that may only shrink, new code must be clean, and each later milestone clears the exceptions in the code it replaces. Each service's public interface is written when the service is first rebuilt.

Exit evidence: the ownership map and the checks are in force and fail the build on a new violation; existing tests pass unchanged. TB-SYS-01 to TB-SYS-03 are fully met when the exceptions list is empty, by Milestone 8.

**Done 2026-11-18.** 22 tables mapped to 8 services, 33 cross-border foreign keys listed, 207 exceptions recorded across 55 files; 556 tests pass. Working rules: [service-borders.md](architecture/service-borders.md).

## Milestone 3: New shell, trip start and fixed commitments

Rebuild Home, the navigation and the start-a-trip flow in the new look. Add tickets, trip facts with firmness and purpose, any-city destinations, and the fixed commitments section. Remove the screens these replace.

Exit evidence: TB-ACC, TB-HOM, TB-FAC, TB-STA-01 to TB-STA-03, TB-FIX-01, TB-FIX-02, TB-FIX-06 and TB-SYS-13 pass, on wide and phone screens.

**Built 2026-11-18; exit evidence not yet complete.** [Plan](superpowers/plans/2026-11-18-shell-trip-start-commitments.md), [API reference](api/v1.md).

- Done and checked locally against the development database: the requirements above in a browser on wide and phone widths, no serious accessibility findings, replay, stale-write and ownership rules on every new route; 612 unit tests pass. Border exceptions fell from 207 to 188.
- Still needed for the exit: apply the migration to the QA database through the protected workflow, deploy to the QA preview, run the QA gate, add QA scenarios for the new trip start and fixed commitments, and try city lookup against the live service.
- Partly met: TB-FAC-04 stores several cities, but showing the travel between them belongs to the itinerary in Milestone 4. TB-SYS-13 records the owner and a visibility setting; a list of other viewers is left to the later stage that needs it.
- The earlier preferences, places and itinerary pages were removed in Milestone 4, and the `/api/trips` routes and the code behind them in Milestone 8.

## Milestone 4: Places, cards and the live itinerary

1. Build the chosen provider into the main recommendation path behind the common adapter, with pictures or illustrations, opening hours, travel times and saved place data. The existing Google adapter covers text search only, so most of this is new.
2. Build slot-based scheduling with the rules of PRD 9.3, pace, provisional dates, assumed transfers and estimated visit lengths.
3. Build the postcard cards, the live itinerary, the shelf, moving, swapping and undo.

At the end of this milestone a traveller can build a trip slot by slot from ranked cards, with templated reasons and without the conversation.

**Built 2026-11-18 and on `main`; exit evidence not yet complete.** [Plan](superpowers/plans/2026-11-18-places-cards-itinerary.md), which lists each piece, its feature branch, the requirements it covers and its pull request (12 to 20).

- Done and checked locally: a traveller builds a trip slot by slot from three ranked cards, with reasons, in a live itinerary that obeys the scheduling rules, and can swap, move, shelve, remove, set a visit length and undo. 707 unit tests, lint, type check and build pass; a browser walk on wide and phone widths against the development database found no serious accessibility problems. Border exceptions fell from 188 to 164.
- Checked on sample places only. The OpenStreetMap reader is tested against the documented reply shapes; no request to the real services has been made from the app.
- Partly met: TB-CRD-02 and TB-CRD-04 (no photos yet, so the card shows the postcard back; price level and rating are unknown in OpenStreetMap and shown as unknown; the position in the day was added to the closer look on 2027-01-01). TB-SYS-09 (Google is not behind the new adapter: its terms forbid saving what a plan needs). TB-ITN-16 (times are local wall-clock values, but a ticket's length across time zones is not worked out). TB-ITN-09 (moving by drag is built as in the prototype but was checked only through the keyboard menu).
- **On `main` since 2026-11-18** (pull request 21, merge commit `3eff116`). Its migration is on the QA and production databases, and the QA preview and production were deployed from it. What remains for the exit: the QA gate with scenarios for cards and the itinerary, one try of the real OpenStreetMap services, and Firefox and WebKit.
- Piece 7b, the removal of the earlier planner, was approved by the developer on 2026-11-18 and is done in Milestone 8: its routes, services and QA catalogue entries are gone; its tables wait for the developer's word.

Exit evidence: TB-CRD, TB-ITN except the agent's offer in TB-ITN-14, TB-FIX-03, TB-FIX-04, TB-TRU-01, TB-TRU-02, TB-TRU-04 to TB-TRU-06, TB-SYS-08, TB-SYS-09, TB-SYS-12, TB-SYS-14 and the place-data half of TB-SYS-11 pass.

## Milestone 5: Guided planning

Add the saved conversation, the AI model boundary with Claude Haiku 5.5, the facts stage, the getting-to-know-you stage, per-topic readiness, slot-first proposals in conversation, worded reasons, and the limited mode.

Exit evidence: TB-AGT except TB-AGT-06 and TB-AGT-12, TB-RSN, TB-FIX-05, TB-TRU-03, the agent's offer in TB-ITN-14, TB-SYS-10 and the AI half of TB-SYS-11 pass. The conversation works with the AI model switched off.

**Built 2026-11-18 and on `main`; exit evidence not yet complete.** [Plan](superpowers/plans/2026-11-19-guided-planning.md), which lists each piece, its feature branch, the requirements it covers and its pull request (22 to 30).

- Done and checked locally, with the AI model switched off: the agent asks for the facts it does not have and then for the traveller's taste, one question at a time, answered by tapping, typing or skipping. The conversation is saved in order and is the same after a reload. Sights are proposed as soon as the days can be laid out and meals once the food question is answered. Each proposal names its slot, day and time and joins the thread. The cards follow the interests, atmosphere and way of getting around the traveller told, and every reason names something about the traveller and the slot. A saved place that fits the open slot is offered. 833 unit tests, lint, type check and build pass; a browser walk at wide and phone widths against the development database found no serious accessibility problems.
- The AI model has one job, reading a typed message into structured data that is checked before anything changes. It is behind a switch, off without a key, and capped per month. **No request has been made to the real model:** everything that needs it was tested with a stand-in.
- Met: TB-AGT-01 to 03, 05, 07 to 09, 13 to 15, TB-RSN-01 to 04, TB-TRU-03, the agent's offer in TB-ITN-14, TB-SYS-10, and the AI half of TB-SYS-11 (the cap in the app; the cap on the account is the developer's to set).
- Partly met: TB-AGT-04 and TB-FIX-05 (a commitment told in conversation is added through the form's own checks, but only the model can read one, so with the model off the agent points to "Already decided"). TB-AGT-11 (tapping any slot works always; "let's do day 4" needs the model). TB-AGT-10 (commitments first, sights before meals, gaps as time to wander; for stays the agent says how many nights have none booked and does not propose hotels). TB-AGT-02 and TB-AGT-03 use a default where the requirement also names the personal profile, which is Milestone 6.
- Differs from the PRD on purpose: section 17 has the model also word the agent's messages and the reasons. Both are templates here, so every sentence can be traced to data. To be revisited with the developer.
- Known limits: a food rule is named on every meal card but not enforced, because saved place data has no dietary tags (proposed for Milestone 8). The day-shape answer does not move the day's start. A proposal made by the workspace joins the thread at the next reload or answer.
- **On `main` since 2026-11-18** (pull request 31, merge commit `4e949a5`). Its migration is on the QA and production databases. What remains for the exit: the QA gate with scenarios for the conversation, the first real call to the model with a key and a spending limit on the account, and Firefox, WebKit and a real phone.

## Milestone 6: Memory

Add the personal profile with sources and sureness, hard limits, the question about why a trip differs, learning across trips, and the profile page.

Exit evidence: TB-MEM, TB-AGT-06 and TB-AGT-12 pass, including isolation between travellers and the rule that stated preferences win.

**Built 2026-11-18 and on `main`; exit evidence not yet complete.** [Plan](superpowers/plans/2026-11-18-memory.md), which lists each piece, its feature branch, the requirements it covers and its pull request (33 to 43).

- Done and checked locally, with the AI model switched off: each traveller has a personal profile of entries on a fixed set of topics, each with its sureness and its source, and a profile page to see, change, remove, add to and forget it. A new trip starts from the profile: the agent confirms a remembered answer instead of asking, names the trip a memory comes from, and asks once why a trip is different when an answer goes against it. A dietary rule given in a trip is offered for every trip and saved on a yes. A place to eat whose listing conflicts with a dietary rule is never proposed; one that cannot confirm a limit is marked; no card says a place is safe for an allergy. A taste is learned once it shows in two finished, ordinary trips. 972 unit tests, lint, type check and build pass; browser walks of the profile page and of a trip that uses the profile found no serious accessibility problems at wide and phone widths. Border exceptions fell from 164 to 162.
- Met: TB-MEM-01, 02, 04 to 14, TB-AGT-06, TB-AGT-12. Isolation between travellers is tested through the store, the use case and the routes, and was checked on the development database with two travellers. The rule that a stated preference is never overwritten holds in both the rules and the store.
- Partly met: TB-MEM-03 (the profile has the `food` topic but nothing can be put in it: saved place data has nothing about cuisine, so a food like could not affect a suggestion; `budget` holds free words and is not used). TB-MEM-07 (a dietary rule given in a trip is offered for every trip with the model off; any other general statement typed in conversation needs the model; everything can be told on the profile page). TB-MEM-13 (every change to either profile is kept in order with its revision; there is no screen to read the history or go back).
- Differs from the approved prototype: the profile page leaves out the slider cards (pace, start of day, daily budget with currency) and the "How this shaped Tokyo" section, and adds a list of values to pick from. The earlier page's change of account name is gone. For the developer to judge.
- Known limits: places saved before the dietary tags existed count as unknown and are not fetched again; most real listings say nothing about diets, so most meal cards will be marked "not confirmed"; a place the traveller searches for or has already picked is not checked against the limits; a remembered pace does not set the plan's pace until it is confirmed; the trip page does not show that a trip is marked as different.
- **On `main` since 2026-11-18** (pull request 44, merge commit `0a21c84`). Its three migrations are on the QA and production databases. What remains for the exit: the QA gate with scenarios for memory, one general statement read by the real model, and Firefox, WebKit and a real phone.
- The code in `src/features/profile` and `src/features/preferences` was removed in Milestone 8. The earlier preference tables wait for the developer's word.

## Milestone 7: Quick plan

Add the five-step brief, the day-at-a-time build, the result report, and switching between the two ways of planning.

Exit evidence: TB-QPL and TB-STA-04 pass; a build interrupted by closing the page resumes on return.

**Built 2026-11-18 and on `main` since 2026-11-19; exit evidence not yet complete.** [Plan](superpowers/plans/2026-11-18-quick-plan.md), which lists each piece, its feature branch, the requirements it covers and its pull request (45 to 53).

- Done and checked locally, with sample places and the AI model switched off: a new Quick plan trip opens on a five-step brief. The brief stores nothing of its own: it is the trip's facts, its fixed commitments and its taste, so the conversation knows everything entered. Answers the personal profile knows are filled in with their source, and a change affects this trip only. "Build my trip" builds one day per request; the trip page shows each day's progress, the days appear in the itinerary as they are built, and a build left part-way continues on return. The agent then reports what it built, what it assumed (each with a link that changes it), what it could not fit and where it was unsure. "Talk it through instead" opens the conversation from the brief, and "Build the rest for me" fills every open slot of any trip.
- Met: TB-QPL-01 to 05, 07 to 13, TB-STA-04. A build interrupted and resumed was checked through the store-backed tests and in a browser: a build started and left was finished by the trip page.
- Partly met: TB-QPL-06 (the "anything else" box is read by a fixed rule: a sentence is understood only when all of it plainly names answers, each shown for a yes before use; the rest is kept as said and affects nothing; the AI model does not read the box). TB-QPL-03 holds for the eight style answers; a budget kept as free words on the profile is not filled into the brief.
- Decided by the builder, for the developer to judge: places a build chose do not count as the traveller's choices when a finished trip teaches the profile; a place whose name is already in the plan ranks lower, by less than a confirmed dietary rule is worth; a choice counts as close when two places are nearly tied (within 0.1 in score); an assumption is changed through a link to the brief, as in the prototype.
- Known limits: changing an assumption does not replace places already built; the build goes by pace, interests, atmosphere, food and getting around, and not yet by the shape of the day, where to stay or the budget; a step is saved when the traveller leaves it, so closing the page in the middle of a step loses that step's unsaved edits; with the real place service a day can need several requests, which was not exercised (the route allows 60 seconds); reading a plan while its trip is being deleted answers 500 instead of 404.
- **On `main` since 2026-11-19** (pull request 54, merge commit `819b83b`). Its two migrations are on the QA and production databases, applied before its code was deployed.
- Still needed for the exit: run the QA gate with scenarios for the brief and the build, try a build against the real OpenStreetMap services, and check Firefox, WebKit and a real phone.

## Milestone 8: Quality and release

Judge both ways of planning against the five sample travellers of PRD 18. Complete accessibility, phone layouts, time zones, performance and cost-cap checks. Record a portfolio demonstration.

Exit evidence: TB-SYS-15 and TB-DSN-01 to TB-DSN-07 pass; every requirement in sections 2 to 13 of the catalogue has passing evidence; full QA on the existing topology; the demonstration is recorded.

**Built 2026-11-19 and on `main` since 2026-11-19; exit evidence not yet complete.** [Plan](superpowers/plans/2026-11-18-quality-release.md), which lists each piece, its feature branch, the requirements it covers and its pull request (55 to 68, and 70 to 74). By the developer's decisions of 2026-11-18 it also retires the earlier planner and brings the Profile page to the approved prototype.

- Done and checked locally, with sample places and the AI model switched off: the earlier planner is gone (routes, services, worker, QA entries and, with the developer's word of 2026-11-19, its 15 tables); the Profile page matches the prototype; the four sample travellers of PRD 18 plan by both ways with no failed check; the design checks pass in Chromium, Firefox and WebKit; times are those of the place whatever clock the server keeps; the QA catalogue describes the new product. 796 unit tests, lint, type check and build pass. The list of border exceptions is empty.
- Met: TB-SYS-15 by the machine's checks, TB-DSN-01 to TB-DSN-07 in three browsers, TB-ITN-09 (moving by drag, checked in three browsers), TB-ITN-16, and TB-SYS-01 to TB-SYS-03. Of the 130 requirements in sections 2 to 13, 117 are met and 13 partly met; [each is listed with its evidence and what is missing](quality/requirements-evidence.md).
- Faults the checks found and fixed on the way: a card that was closed when the traveller would arrive, a place offered although already decided, time to wander running into a booking, a packed day left without lunch, movement on hover under reduced motion, a slider that jumped back while saving, touch targets under 24 px, an assumed transfer arriving by the wrong clock, and a night flight that did not block the day it landed.
- **On `main` since 2026-11-19** (pull request 69, merge commit `9a06c3e`). Its migration, which drops the earlier planner's 15 tables, reached QA and production after its code was deployed; the tables were copied out first.
- Known limits: a trip across the International Date Line eastwards showed the repeated date once (until 2027-01-02, Milestone 10); the sample places have six restaurant names and nine sights per city outside Tokyo.
- Still needed for the exit: the developer's reading of the eight sample itineraries (PRD 18's sixth point); the QA gate, where every feature built since the last one is a `candidate`; a real phone and a screen reader; the first real call to the AI model and to the OpenStreetMap services; and the portfolio demonstration.

## Milestone 9: Trustworthy facts, wording and realistic days

Make every fact on a card traceable to its source, put the model's wording behind a check, and make each day realistic: breakfast, where the traveller stays, time zones and time allowed at airports and stations.

Branch `milestone/9-trustworthy-wording`. [Plan](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md), which lists each piece, its feature branch, the requirements it covers and its pull request. [Design](superpowers/specs/2026-11-19-traceable-facts-and-model-wording-design.md).

Build order: Overpass from Vercel, then Part 1 (traceable place facts), Part 4 (realistic days), Part 2 (private records of reasons and messages), Part 3 (model wording).

**Built 2026-11-22 on the milestone branch; not yet on `main`.** It adds TB-AGT-16, TB-CRD-13, TB-FIX-07, TB-FIX-08, TB-ITN-21 to 27, TB-SYS-16 and TB-SYS-17 to the [requirements](requirements.md), and the trip page, the facts drawer and the fair-use limits to the product.

Exit evidence: every fact a card shows is true of stored data and traceable to its source; the model's wording sits behind a check; each day shows breakfast, the stay, time allowed at airports and stations, and real ticket lengths. Of the 143 requirements that sections 2 to 13 held then, 128 were met and 15 partly met ([each listed with its evidence, as of now](quality/requirements-evidence.md)). The evidence is lint, type check, 1276 unit tests and the build; the five sample travellers with 0 failed checks ([report](quality/sample-travellers.md)); the design checks in Chromium, Firefox and WebKit ([report](quality/design-checks.md)); the 7 local `@critical` journeys; and two evaluations with the real model ([reading](quality/model-eval.md), 41 of 43; [wording](quality/model-eval-wording.md), 28 of 35, every miss a safe fallback to the template).

- Partly met since this milestone: TB-RSN-03 and TB-TRU-02, because the wording check has two known gaps (a non-letter character such as a full-width digit, an emoji, a euro sign or a star passes; the allow-list limits only added words, so a dropped qualifier or a swapped function word before a gap can make a free sentence untrue). Both were closed on 2027-01-01. **`AI_WORDING` stays off in QA and production** until the evaluation has run again with the model and the developer has reviewed the list of replacements.
- Conditions: real places stay off in QA and production until they are tried against the real service. The shared deadline they also waited for is built (2027-01-01).
- **Release step: the milestone's eight migrations go to production before `main` deploys**, because every `/api` and auth request writes `fair_use_counts` and trip pages read `plan_versions.restores` and `wording_records`: `20261119160000_place_provenance`, `20261119170000_ticket_time_zones`, `20261119180000_stay_position`, `20261120090000_place_gone`, `20261120160000_fair_use`, `20261121100000_wording_records`, `20261121120000_time_windows`, `20261121180000_plan_version_restores`. All eight are on development and QA (since 2026-12-29); none is on production.
- Still needed after the merge: the QA gate; the first places from OpenStreetMap that reach a plan, by the developer's measurement (piece 1); the developer's reading of the sample itineraries; a real phone and a screen reader.

## Milestone 10: A keepsake look with craft

Make the public pages and the main screens look made by hand, not generated, without changing what the product does.

Branch `milestone/10-keepsake-look`, cut from `milestone/9-trustworthy-wording` because Milestone 9 is not yet on `main`.

**In progress since 2026-12-26.** It adds TB-ACC-03, TB-ACC-04, TB-HOM-06, TB-HOM-07, TB-FAC-06, TB-ITN-28, TB-RSN-05, TB-TRU-07 to 10, TB-DSN-10 to 12 and TB-LND-01 to 09 to the [requirements](requirements.md). How to judge a screen is in the [design principles](design/principles.md).

Exit evidence: TB-LND, TB-DSN-01 to 12, TB-HOM-06, TB-HOM-07 and TB-FAC-06 pass, and the developer has judged every main screen on the real site.

Built so far:

- **The landing page** ([PRD 15.6](prd.md#156-the-landing-page)): one day of travel in ten scenes under a painted sky that goes from morning to night, with a plane that flies the whole page. It is the third version. The third was chosen on 2026-12-28 out of five pitches shown as full scrolling pages. It was reviewed independently, and the five faults that had to be fixed are fixed.
- **The signed-in screens:** a sign-in page with a photograph, Home with city covers and folded drafts, a trip page with one Trip facts drawer and one More menu, Profile as one sheet, the sample trip marked as a sample, and one scale for corners, labels and buttons.
- **The photograph and the travel papers** (2027-01-01): every screen behind the sign-in, and sign-in itself, has one photograph, and papers that each carry a fact: luggage tags for cities and for what the traveller told, tickets for bookings, postage stamps for kinds of places, postmarks for a city's day. A finished plan shows its days first, with the report beside them (TB-DSN-01, TB-DSN-10).
- **One palette with the landing page** (2027-01-01): every page now starts in a pale band of the landing page's morning sky (made paler and shorter on 2027-01-02, developer), and tickets and stamps have the same navy, plum, green and teal (TB-DSN-01).
- **Home without a trip** (2027-01-01): one open day of the sample trip as a picture of the traveller's own, with a call to plan the first one (TB-HOM-07).
- **Six findings of the branch review** (2027-01-01): saving again after a change somewhere else, a change of facts that moves many picks, the diet and allergy mark on every card of a place to eat, days in the air and over the date line, and at most five open requests about a place fact.
- **A listing's no, and the date line** (2027-01-02): a card and the Quick plan report say outright that a listing says no to a diet (TB-MEM-05); a flight back over the date line repeats its dates under the city of arrival (TB-ITN-26). A day spent wholly on board says where the traveller is going and when they land (TB-ITN-24, developer, 2027-01-02). Nights are counted as slept, with a small stamp that says why there is one more; a booking on a repeated date names the city that was assumed and can be corrected (TB-ITN-07, TB-ITN-26).
- **What crosses the edge of a trip or a day** (2027-01-02): a booking that began before the first day is placed on the days it still holds; a night on board counts as a night, also without an end date; a ticket's length is exact, over midnight too (TB-ITN-02, TB-ITN-07, TB-ITN-24, TB-FIX-01).
- **The smaller findings of the branch review** (2027-01-02): a double click makes one change, and a second change waits for the first; nothing typed is dropped without a word; removing something decided asks first; a build stops when its page is left; a call to the AI model that got no answer counts against the caps; pictures load at the size they are drawn, which took Home on a wide screen from 1,652 to 358 KB (TB-SYS-05, TB-SYS-07, TB-SYS-11, TB-QPL-04, TB-QPL-08, TB-STA-02).
- **Speed** (2026-12-28): reads go side by side, a plan version is written in one statement, and a built day reads its city's places once. On the development server a pick went from 1,187 to 387 ms, undo from 1,033 to 325, a Quick plan day from 1,475 to 469 and the trip page from 797 to 305. A change that another one overtook now answers `stale_revision` instead of a 500, and a process keeps at most five changes open at once.
- **Four pieces of 2026-12-31:** tabs, search and filters on Saved for later (TB-ITN-28); Besley as the headline typeface; true words on who chose a place, with the trace of a fact kept internal (TB-RSN-05, TB-TRU-07); and the five-step brief in the look of Home and Create.
- **Sample places** (2027-01-01): a trip that uses them says so in one line under its name (TB-DSN-11).
- **Sign-ups closed on production** (built 2027-01-01, in force with the release) until the developer opens them, by a setting that fails safe ([how](nextauth-setup.md#closing-and-opening-sign-ups), TB-ACC-03).
- **Asking where a place fact comes from** (2027-01-01): a small form on the Profile page, and a command the developer reads the requests with and copies each answer from into an email ([how](answering-trace-requests.md), TB-TRU-07 to TB-TRU-10).

Checked on 2027-01-02, after the night's pieces: 2,165 unit tests, lint and type check; the design checks in Chromium, 135 of 135; the sample travellers with 0 failed checks. CI built it. Firefox, WebKit and `@critical` were not run.

Checked on 2027-01-01, with the form: 1,526 unit tests, lint, type check and the build; the sample travellers with 0 failed checks; the design checks in three browsers on Windows, with the exceptions named in the [evidence](quality/requirements-evidence.md). `@critical` was not run.

Checked on 2026-12-31, after the four pieces: the related unit tests, lint and type check, and the design checks in Chromium, 102 of 102. The sample travellers ran with 0 failed checks before the last fixes to the brief.

Checked on 2026-12-29: 1,384 unit tests, lint, type check and the build; the design checks in three browsers ([report](quality/design-checks.md)); the landing page's own browser tests in Chromium, Firefox and phone-size Chrome. The local `@critical` browser tests, 7 of 7. On 2026-12-28, before the last landing page: the sample travellers with 0 failed checks.

Decided by the developer:

- 2026-12-26: the look stays keepsake; a started trip leads Home, and a traveller with none sees what a started trip looks like; cities, trip length and firmness are edited in the trip brief only.
- 2026-12-27: the landing page is a scroll story in one calm palette, with a plane that flies the whole page and no random colour fields or wave patterns.
- 2026-12-31: Besley is the headline typeface. Saved for later gets tabs, search and filters. "You chose this" is said only when it is true, and the trace of a fact is internal, given on request through a separate process.
- 2027-01-01: the trace of a fact is asked for with a small form on Profile and answered by the developer by email, by the five rules now in TB-TRU-08 to TB-TRU-10.
- 2027-01-01, the look behind the sign-in: "lets go with the photograph but include travel elements like the travel stamps or other nice and cute references to traveling". For a traveller with no trip, one open day as a picture of what their own trip can look like, with a call to start the first one. One line under a trip's name while it uses sample places.
- 2027-01-01, sign-ups: "we should not have any real users right now. if anything, block sign-ups on productions since its not ready and keep the public facing landing page we designed" (TB-ACC-03).
- 2026-12-28: the new Keepsake version, with its sky from morning to night. Highlighted words are fine when they are few. Removing the patterns that look like AI must not make a page bland. "Features coming soon" replaces a list of limits.

Open:

- The new landing page on a real phone with Safari.
- The migration `20270101010000_trace_requests` on QA and on production, each before the code is deployed there.

## Later stages

Discover and collections, templates and starting from another itinerary, publishing, observations on Home, planning together, and a phone app follow the first version. Each needs its own product decisions and is listed under TB-LTR in the [requirements](requirements.md#14-later-stages).
