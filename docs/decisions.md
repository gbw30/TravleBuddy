# Decisions of the developer

Status: operational
Authority: The record of what the developer decided, when and in which words. Where it differs from the [requirements](requirements.md), the requirements win
Related: [Requirements](requirements.md), [PRD](prd.md), [roadmap](roadmap.md), [ideas for later](ideas-for-later.md)
Last reviewed: 2027-01-02

Each entry says what was asked, what the developer answered, and what it changed. Words in quotation marks are exact, as typed or dictated; " … " marks what was left out. An answer without quotation marks is retold, because only a retelling was kept.

Use it when a direction changes: quote the earlier decision with its date, and write the new reason down. A new decision goes at the top of its day, and the one it replaces gets the words "replaced on" and the date.

What an agent chose or proposed is not here. The numbers 1 to 25 on 2027-01-02 are one list of open questions, answered together.

## January 2027

### 2027-01-02

- **1: Is Home for someone without a trip right as built?** "The home for someone without a trip is correct. I'll accept it." Changed: TB-HOM-07.
- **2: Who can sign in while the site is closed?** "Existing accounts and listed addresses can get in for question 2. And also any QA agent in our agent orchestration system should also be able to get in. Any agent in our developing team can get in, but no new users should be able to get in." Changed: TB-ACC-03; docs/nextauth-setup.md; PRD. Kept in: [nextauth-setup](nextauth-setup.md), [prd](prd.md).
- **3: Is a limit of five open requests about a place fact right?** "For decision 3, 5 is fine." Changed: TB-TRU-08.
- **4: The requirement sentences not yet confirmed word for word, and the documentation.** "The sentences that I have not confirmed, I just want you to update our documentation to a new version based on the newest requirements that we've come up with, the newest assigned decisions that we've caused, and the new features that we've implemented. Ensure that it's all relevant context that's properly stored in a well-organized file system that is agent retrieval friendly, so it must be indexed. I also want the rest of our documentation to be in a file system folder structure that is indexed and easy for agents to retrieve. I agree that the interface follows the keepsake direction and that a traveler with no trip sees on home on one open day, sample trip. Yeah, that also works. As long as I have confirmed it when you've prompted me, then you can quote me, and then if I ever change directions, you can refer back to it and explain the context of when I chose this, and then I can explain my new reasoning for changing directions. So you can apply this same judgment for all the sentences that I haven't confirmed word for word. Even though they all seem decently accurate." Changed: The unconfirmed requirement sentences stand; docs/ and its index; this register.
- **5: Nights when a flight back over the date line repeats a date.** "For decision 5, I want to keep how many nights the person sleeps when they fly back over the deadline. But I also want you to put a tiny pop-up or tiny note that explains that it's nights slept because of time zone. So maybe a little warning or reminder that you're crossing the time zone to explain why. It shouldn't be too big. It shouldn't get in the way of other components. And you can style it as a little stamp or another reference to traveling." Changed: TB-ITN-07.
- **6: A booking that fits either city on a repeated date.** "For decision 6, I like option A. If decision 6 is about a repeated date because of time zone conflicts, then we can assume, based on their already inputted travel decisions on like which cities they're gonna be at for which amount of days. So we can make that assumption, and we can mention that we made the assumption, and they can correct us if we're wrong." Changed: TB-ITN-26.
- **7: Should a ticket added later say where it leaves from and where it goes?** "For decision 7, I like the idea of Option A." Changed: TB-FIX-02, TB-ITN-24; PRD. Kept in: [prd](prd.md), [requirements](requirements.md).
- **8: The unmeasured minutes shown on Create.** "For decision 8, because no one's going to be seeing it, we can just hide them for now, but keep them available so that once we actually finish the product and we measure it, we can put the correct metrics on there. But I guess we can hide it for now." It is about the Create screen.
- **9: May an emailed answer repeat the traveller's allergies?** "We just mention allergies, but we don't mention the specific allergies. And if they want these specific allergies, then we can later figure out a way to prove their identity through a verification code on the app, perhaps." Changed: TB-TRU-09, TB-TRU-10; PRD 14. Kept in: [prd](prd.md), [requirements](requirements.md).
- **10: Remove the OpenStreetMap link from the closer look?** "We can remove the OpenStreetMap link from the closer look." Changed: TB-TRU-07.
- **11: May a reason say a place has a Wikipedia or Wikidata entry?** (No decision yet.) "I need a better explanation for decision 11 with more context."
- **12: Step 4 of the Quick plan form is longer than one screen.** No answer yet. It is about PRD 11.1.
- **13: Which of the 17 minor review findings are fixed?** "I want you to first fix those 9 for decision 13, but later finish fixing the other 17 once those 9 are fixed. So you can separate those 9 as priority fixes and the rest as secondary fixes."
- **14: The two known faults left alone.** "For decision 14, fix both."
- **15: One sentence for the product description: what counts as the traveller's own choice.** "for decision 15. You can add it, but make it so that there's like a Q&A section that is accessible, and this can be added as one of the questions in the Q&A section of how our website behaves." Changed: TB-ACC-04, TB-RSN-05; PRD. Kept in: [prd](prd.md), [requirements](requirements.md).
- **16: Real places instead of sample places.** "This shift 16, we're going to try it first, and then once it's ready, we're going to release it. We can start with a limited amount of locations first, and then expand. Especially because we have to measure our token spend per user trip so that we can see the viability of making it back with ad revenue by placing ads on our website or through other forms of revenue obtaining methods, like perhaps a … a month premium membership or something along the lines." Changed: TB-SYS-09, TB-SYS-11.
- **17: The limit on city lookups.** "For decision 17, we can go with option A." To be built when real places are switched on.
- **18: Using the AI model in conversation, with a spending limit the developer sets.** "We can try it for decision 18. So option A." No limit is named yet (TB-SYS-11).
- **19: The AI model's wording.** "we can determine if the model's wording is worth paying for after we test the model's output on real places with real situations. So we can save this decision for later." It stays off (TB-RSN-03, TB-TRU-02).
- **20: Privacy notice, data use, cookies and consent.** "For decision 20, start now. I want you to create a proper privacy notice, data usage notice. I want a team lead and sub-agents to research all the legal constraints that involve proper use of data. And I want you to draft all of it and ensure that it is accurate to how we use their data, and that there is a way for users to consent to it. Include cookies also. Cookie policy should also be included. I want you to start that now. So for decision 20, option A. But I want a team lead and their sub-agents to handle this task so that it can be high quality. And I want it to go through multiple reviews. I wanted you to compare it with other websites and businesses, privacy notices, and ensure that it complies with US and international law and state law." Drafts only; no requirement until the developer has read them.
- **22: Branches, the QA preview and releases.** (A design first; replaces the 2026-11-21 rules only once the developer approves it.) "for the session 22. I want the QA branch to update from the development branch. And I want the milestone branches to merge into the development branch, which is like our GitHub main. And then I don't want automatic redeploys on Vercel. I want redeploys to only happen when we decide to push up from the QA branch, so the correct software engineering practices are being applied. So we're gonna be pushing to development. Development will then update the QA branch with a migration and a proper CI gate. Then QA will have the preview, and then production agents can hop on the preview of the QA branch and do QA there, and then push to production. That way we're not making changes in production. Agents are not messing with production settings or creating new accounts in production. And to finalize this QA, CI/CD, you can give me a report after something gets pushed up to QA." Changed: AGENTS.md, operating constraints (not yet changed). Kept in: [nextauth-setup](nextauth-setup.md).
- **23: The steps of the release.** (The exact words are in the team's notes and come here with the release.) Agreed, with one step to be done first. Changed: [Roadmap](roadmap.md).
- **24: Housekeeping that belongs to the release.** Yes, option A, with the release.
- **25: The developer's own look at the real site.** "And I can do 25 some other time."
- **Four design questions (report on a phone, a day wholly in the air, travel times, Home with only an empty draft) and the amount of sky.** The recommendations: keep, add one line, keep, keep. "All recommendations are correct, proceed" Changed: TB-ITN-24, TB-DSN-01; PRD. Kept in: [roadmap](roadmap.md), [prd](prd.md), [requirements](requirements.md).
- **The one-palette pitch: keep the sky behind the sign-in, or only the small colours?** (Refines the 2027-01-01 colour decision.) "A, less sky. Keep the sky but the team makes it paler or shorter and shows you again" Changed: TB-DSN-01, TB-DSN-10. Kept in: [roadmap](roadmap.md).

### 2027-01-01

- **What to fix about a listing that says no to a diet, and the flight back over the date line.** "Both. Say a listing's no outright, and finish the date-line flight case" Changed: TB-MEM-05, TB-TRU-05, TB-RSN-02, TB-CRD-04, TB-ITN-26; PRD. Kept in: [prd](prd.md), [requirements](requirements.md), [roadmap](roadmap.md).
- **Is the limit of five open requests about a place fact to be changed, given that a sixth sent at the same instant can pass?** Five stays. The sixth request at the same instant was not chosen for fixing and is a known limit. Changed: TB-TRU-08.
- **Own instruction: the colours behind the sign-in.** (Refined on 2027-01-02: less sky.) "I want to make sure that this style that we're using properly fits with our landing page kind of palette. It doesn't have to be an exact match, but I want it to be a more similar color palette so that the user doesn't think that they're on a completely different website as soon as they log in." Changed: TB-DSN-01.
- **Own standing rule: how design questions reach the developer.** "it can create a pitch … I can watch it on a video or a slideshow." Changed: TB-DSN-12.
- **Which findings of the branch review are fixed before the merge?** Fix findings 1 to 5 and 8 now; 6 (allergies in an emailed answer), 7 (a limit on city lookups) and the 17 minor ones wait. Findings 6, 7 and the minor ones were answered on 2027-01-02 (answers 9, 17 and 13). Changed: TB-ITN-26, TB-ITN-07 and others. Kept in: [roadmap](roadmap.md).
- **Three pitches for a calmer look of Home, Create, the trip page and Profile.** "lets go with the photograph but include travel elements like the travel stamps or other nice and cute references to traveling" Changed: TB-DSN-01, TB-DSN-10, TB-DSN-12. Kept in: [roadmap](roadmap.md), [principles](design/principles.md).
- **What Home shows a traveller with no trip.** (Refines 2026-12-26.) "for someone with no trips yet, i like the idea of one open day, but instead, how about we do something like 'this is what YOUR trip can look like' with a call to action 'start planning your first trip now!'. don't use my exact phrases, these are inspiration. I want you to research other product selling websites and find selling patterns that can be used for this moment, since the user has demonstrated interest but has yet to use it so we need to give them confidence and a better idea of what they are getting into." Changed: TB-HOM-07, TB-HOM-04; PRD 4. Kept in: [prd](prd.md), [requirements](requirements.md), [roadmap](roadmap.md).
- **How a trip that uses sample places says so.** The live site keeps sample places for now; the aim is real places with real references. "for now we can have one line under the trips name" "any necessary disclaimer that is general as a one line while specific disclaimers can go under their respective component" Changed: TB-DSN-11; PRD 17; design principles. Kept in: [prd](prd.md), [requirements](requirements.md), [roadmap](roadmap.md), [principles](design/principles.md).
- **Should production take new sign-ups before it is ready?** "we should not have any real users right now. if anything, block sign-ups on productions since its not ready and keep the public facing landing page we designed" Changed: TB-ACC-03; PRD 3; docs/nextauth-setup.md. Kept in: [roadmap](roadmap.md), [prd](prd.md), [requirements](requirements.md).
- **What to run overnight.** "The full queue. All six items: four fixes, the branch review and two screen mockups"
- **Own instruction on the overnight run.** "continue building everything that has been plan overnight …" "push changes to github as features and tasks are completed"
- **A sent answer about a place fact can outlive its deleted trip.** Is a reminder enough? "Reminder is enough. Keep the 90-day mailbox cleanup and reword TB-TRU-10 to say exactly that" Changed: TB-TRU-10; PRD 14; answering guide. Kept in: [prd](prd.md), [requirements](requirements.md), [answering-trace-requests](answering-trace-requests.md).
- **How a traveller asks where a place fact comes from.** "Form on Profile. Route 1: a small form on Profile, you answer by email." Changed: TB-TRU-07; PRD 14. Kept in: [roadmap](roadmap.md), [prd](prd.md), [requirements](requirements.md).
- **The five rules proposed for that form.** "Yes to all five" Changed: TB-TRU-08 to TB-TRU-10 (TB-TRU-09 and 10 refined on 2027-01-01 and 2027-01-02). Kept in: [roadmap](roadmap.md), [requirements](requirements.md).
- **May the database migration for that form be run on the development database?** "Yes, run it"

## December 2026

### 2026-12-31

- **How the Saved for later list is ordered and searched.** (Replaced the three sort options that had been proposed.) "I think that it would be good to have different tabs on this Save for Later section that are for all or by kind, and then have each tab's list sorted by the latest first. You can also include like additional filters and a search bar for these places in case they remember them." Changed: TB-ITN-28; PRD 9.5. Kept in: [roadmap](roadmap.md), [prd](prd.md), [requirements](requirements.md).
- **The headline typeface.** (Replaces the Fraunces choice of 2026-11-16.) "I think Besley works." Changed: TB-DSN-01; design tokens. Kept in: [roadmap](roadmap.md), [prototype-review](design/prototype-review.md).
- **Who sees the trace of a fact, and what the site says about who chose a place.** (How to ask was settled on 2027-01-01.) "The trace is only for us, and we should be able to give it to the user upon request through a specific process or form that is separate. … But in the meantime, it should be kept internally. I also want to make sure that whenever we mention that you chose this, that we are correct. That saying you chose this should be the most the user can get. Like, you chose this versus I suggested this and you picked it." Changed: TB-TRU-07, TB-RSN-05. Kept in: [roadmap](roadmap.md), [requirements](requirements.md).
- **Should the Quick plan form get the same look as Home, Create and the trip page?** "Bring 5 to the same standard." Changed: TB-QPL-01, TB-DSN-10. Kept in: [roadmap](roadmap.md).

### 2026-12-29

- **Own rule for any redesign (date it was written down).** "I want you to improve instead of regress." Changed: Design principles. Kept in: [principles](design/principles.md).
- **How much a screen is checked (date it was written down).** A main screen gets one independent review, not hours of extra checks. Changed: Design principles. Kept in: [principles](design/principles.md).

### 2026-12-28

- **Which version of the landing page, out of five pitches shown as full scrolling pages?** The third version. Changed: TB-LND-01 to TB-LND-09. Kept in: [roadmap](roadmap.md).
- **How the new look is judged and what the page says about limits.** The new keepsake version with a sky from morning to night. Highlighted words are fine when few. Removing patterns that look generated must not make a page bland. Features coming soon replaces a list of limits. Changed: TB-DSN-10, TB-LND-07; design principles. Kept in: [roadmap](roadmap.md), [principles](design/principles.md).
- **How a new look is approved (first said on 2026-11-15).** A mockup first, then the build. For a page that moves, the mockup is the whole scrolling page with a film of the scroll. Changed: TB-DSN-12; PRD 15. Kept in: [prd](prd.md), [requirements](requirements.md), [principles](design/principles.md).

### 2026-12-27

- **The landing page: which of two mockups, and what style?** The second version of the scroll story: one calm palette, a plane that flies the whole page, no random colour fields or wave patterns. Changed: TB-LND-01, TB-DSN-01; PRD 15. Kept in: [roadmap](roadmap.md), [prd](prd.md), commit 4723711.

### 2026-12-26

- **The look, Home, and where trip facts are edited.** The look stays keepsake. A started trip leads Home, and a traveller with none sees what a started trip looks like (refined on 2027-01-01). Cities, trip length and firmness are edited in the trip brief only. Changed: TB-HOM-06, TB-HOM-07, TB-FAC-06; PRD 4, 5. Kept in: [roadmap](roadmap.md), [prd](prd.md), [requirements](requirements.md).
- **What the landing page is.** The one exception to brief pages: it tells its story as the visitor scrolls, never takes over the scrolling, and stands finished with reduced motion. Changed: TB-LND-01 to TB-LND-04; PRD 15.6. Kept in: [prd](prd.md), [requirements](requirements.md).

## November 2026

### 2026-11-22

- **The old browser walk scripts no longer exist.** What stands in for them? The design-check walk in three browsers and the local critical journeys. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).

### 2026-11-21

- **What a traveller who skipped how they get around is given.** Short hops are walked, the rest uses public transport, and the agent says so. Changed: TB-ITN-06, TB-ITN-27. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **How to speed up the remaining pieces of Milestone 9.** Five changes: the most capable model reviews only risky pieces; design checks run in one browser per piece and all three before the final review; critical browser tests only for pieces that touch them; three pieces built together; independent pieces built side by side in worktrees. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md), commit 0a301b1.
- **Branches, checks and reviews for each piece.** (Replaces the per-piece feature branches of 2026-11-18. Answer 22 of 2027-01-02 proposes a further change.) No more feature branches: each piece goes straight to the milestone branch. Checks are selective per change and complete per milestone. Only risky pieces get their own review. Changed: AGENTS.md; operating constraints. Kept in: [operating-constraints](operating-constraints.md), [AGENTS](../AGENTS.md), [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md), commit 54ceca8.
- **May the read-only production check cause fair-use counter writes?** Yes (option A): only those writes are exempt. Changed: TB-SYS-16; operating constraints. Kept in: [operating-constraints](operating-constraints.md), commit fcff524.

### 2026-11-20

- **A report that saving the trip facts undid part of the conversation.** Build that fix straight after the piece in hand; it reaches the main branch with the milestone. Changed: TB-FAC-01 to TB-FAC-03, TB-AGT-03. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **Questions about breakfast, ticket types and places added by hand.** A breakfast place may be chosen again on another day; a ticket needs a type; a traveller can remove a place they added. Changed: TB-ITN-21, TB-FIX-08, TB-CRD-13. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **What to do with what the reviews left open.** "fix the wave scope" Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **The design for fair use: how one person is counted.** Approved, with a combination of identifiers instead of the internet address, so that one person with several email accounts still counts once. Changed: TB-SYS-16, TB-SYS-17. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **Mockups for a day with two cities, going back a day, and walking or transit (1B, 2A, 3A).** Rows grouped by city; a calendar cue when a date repeats; both ways shown on one line, not a separate badge. Changed: TB-ITN-25, TB-ITN-26, TB-ITN-27. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **How a time window is shown, including open ends.** The bar (option 4B), with a design decision on windows open at one end or both. Changed: TB-ITN-22. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **Two rounds of mockups for the trip page: the picks and the reasons.** "A main selling point of this product is that you can see the schedule being built live" "add value to the user experience, which is a differentiation factor" Changed: TB-AGT-01 to TB-AGT-03, TB-FAC-01, TB-ITN-02. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **The trip page: which of the mockups, and motion on touch or with reduced motion.** The question is the headline, the planning area is a desk with the itinerary as a sheet, a slip for answers, folded days, a pick that is previewed, flown and stamped, and a trip facts drawer. With reduced motion a short fade; touch screens keep the flight and stamp. Changed: TB-AGT-01, TB-FAC-01, TB-ITN-02, TB-DSN-02, TB-DSN-03. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md), commit 0f65913.
- **What happens to picks that a change of nights or dates displaces.** Option A: the drawer names each one before saving, and it goes back to Saved for later. Changed: TB-FAC-01, TB-AGT-03. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).
- **How to try real places after the failed live test.** Production goes back to sample places; the QA preview moves to this milestone, with real places there only. Changed: TB-SYS-09. Kept in: [2026-11-19-trustworthy-facts-and-realistic-days](superpowers/plans/2026-11-19-trustworthy-facts-and-realistic-days.md).

### 2026-11-19

- **How the AI model words the agent's messages.** "I want to make accuracy a priority. If we can use C and have the model rephrase verified facts and we can ensure our sources for the facts are traceable and reliable, then we can use this route." Changed: TB-RSN-01 to TB-RSN-03, TB-TRU-02; PRD 17. Kept in: [2026-11-19-traceable-facts-and-model-wording-design](superpowers/specs/2026-11-19-traceable-facts-and-model-wording-design.md), [2026-11-18-quality-release](superpowers/plans/2026-11-18-quality-release.md).
- **Breakfast, travel to and from where one stays, and time zones (asked after reading the sample trips).** "unless they prefer no breakfast" Changed: TB-AGT-16, TB-ITN-21 to TB-ITN-24, TB-FIX-07. Kept in: [2026-11-19-traceable-facts-and-model-wording-design](superpowers/specs/2026-11-19-traceable-facts-and-model-wording-design.md).
- **The design for traceable facts, visible doubt, model wording and realistic days.** Approved. Changed: Milestone 9; TB-ITN-16 and others. Kept in: [2026-11-19-traceable-facts-and-model-wording-design](superpowers/specs/2026-11-19-traceable-facts-and-model-wording-design.md).
- **May the earlier planner's database tables be dropped?** "Drop old tables, we have no real data or users." Changed: TB-SYS-01 to TB-SYS-03. Kept in: [2026-11-18-quality-release](superpowers/plans/2026-11-18-quality-release.md), [current-implementation](status/current-implementation.md).
- **The AI model's share of the monthly spending cap.** 15 US dollars a month. Changed: TB-SYS-11; PRD 17, 19. Kept in: [prd](prd.md), [current-implementation](status/current-implementation.md), commit 2e2d92c.
- **The closer look (enlarged or overlay) and the itinerary on a phone (sheet or tab).** Enlarged card, and a sheet that closes on Choose and keeps focus. Changed: TB-CRD-04, TB-DSN-04, TB-DSN-05, TB-DSN-08. Kept in: [prototype-review](design/prototype-review.md), [prd](prd.md), [2026-11-18-quality-release](superpowers/plans/2026-11-18-quality-release.md), commit feff99c.
- **Phone layouts.** 390 px is the target phone; fix the faults found at 320 px and two small phone faults. Changed: TB-DSN-04. Kept in: [2026-11-18-quality-release](superpowers/plans/2026-11-18-quality-release.md).
- **Merge Milestones 7 and 8 into main.** Merged at the developer's request. Changed: Milestones 7 and 8. Kept in: [current-implementation](status/current-implementation.md), [roadmap](roadmap.md).

### 2026-11-18

- **How milestones are built and merged.** (Per-piece feature branches replaced on 2026-11-21.) Each milestone on its own branch, merged into main by pull request together with the developer. Changed: AGENTS.md; operating constraints. Kept in: [operating-constraints](operating-constraints.md), [AGENTS](../AGENTS.md), [roadmap](roadmap.md).
- **What happens to the background worker.** It is removed. No always-on worker host unless the developer reverses this. Changed: TB-SYS-08; AGENTS.md. Kept in: [AGENTS](../AGENTS.md), [operating-constraints](operating-constraints.md).
- **Should service borders be reworked first, or enforced now with a shrinking list of exceptions?** Option B: enforced now, with a list of exceptions that may only shrink. Changed: TB-SYS-01 to TB-SYS-03; ADR-010. Kept in: [adr-010-service-borders-by-shrinking-exceptions](architecture/adr-010-service-borders-by-shrinking-exceptions.md).
- **The Profile page and the earlier planner.** The Profile page is to match the prototype fully, old code may be overwritten, and the earlier planner may be removed. Changed: TB-MEM-03, TB-MEM-11; Milestone 8. Kept in: [2026-11-18-quality-release](superpowers/plans/2026-11-18-quality-release.md), [roadmap](roadmap.md), commit 99918d6.
- **Merge Milestones 4 to 6 into main.** Merged at the developer's request. Changed: Milestones 4 to 6. Kept in: [current-implementation](status/current-implementation.md), [roadmap](roadmap.md), commit 937c1a0.

### 2026-11-16

- **Is the prototype approved, and which typeface?** The overall look is approved; Fraunces for headlines (replaced on 2026-12-31 by Besley), Geist for text. Changed: TB-DSN-08, TB-DSN-09. Kept in: [prototype-review](design/prototype-review.md).

### 2026-11-15

- **Are cards without photos acceptable?** Yes, the back of a postcard for now; a freely licensed photo where one exists. Changed: TB-CRD-02; ADR-009. Kept in: [prototype-review](design/prototype-review.md), [adr-009-place-data-provider](architecture/adr-009-place-data-provider.md).
- **The first look of the prototype.** A visual rework was requested. Changed: TB-DSN-01. Kept in: [prototype-review](design/prototype-review.md).

### 2026-11-12

- **Which place-data provider if Google does not fit the spending cap?** The first version runs on OpenStreetMap data; Google is kept ready to switch on when there are funds. Changed: TB-SYS-09, TB-SYS-12; ADR-009. Kept in: [adr-009-place-data-provider](architecture/adr-009-place-data-provider.md).
- **How the code is divided, looking ahead.** A later move to separately deployed services should be cheap. Changed: ADR-008. Kept in: [adr-008-modular-services-in-one-deployment](architecture/adr-008-modular-services-in-one-deployment.md).

## August 2026

### 2026-08-06

- **Two known upstream dependency audit findings with no fix available.** Accepted for the time being and tracked. Changed: Developer finish guide. Kept in: [developer-finish-guide](developer-finish-guide.md).

### 2026-08-04

- **How many branches, databases and deployment targets there are.** A small fixed set: no new database, project or preview environment without explicit approval. (Branch rules refined on 2026-11-18 and 2026-11-21.). Changed: AGENTS.md; operating constraints. Kept in: [operating-constraints](operating-constraints.md), [AGENTS](../AGENTS.md).
