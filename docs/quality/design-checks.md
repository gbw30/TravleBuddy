# Design checks on the real screens

Status: evidence
Authority: What the design walk found. Written by `npm run quality:design`; do not edit by hand.
Related: [requirements](../requirements.md) TB-DSN-01 to TB-DSN-07, TB-ITN-09

Every real screen (Home, Create, a trip with cards, the brief, Profile) is opened in each browser at desktop and phone width, with motion on and asked off, signed in as the development user against the sample places.

A machine cannot judge whether the screens look like a keepsake, or whether a phone is pleasant to use. Those stay the developer's.

| Browser | Checks | Requirements with a failed check |
| --- | --- | --- |
| Chromium 149.0.7827.55 | 102 of 102 pass |  |
| Firefox 151.0 | 102 of 102 pass |  |
| WebKit 26.5 | 102 of 102 pass |  |

## Chromium

| Screen | Check | Requirement | Result | What was found |
| --- | --- | --- | --- | --- |
| Home | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Home | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Home | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Home | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Home | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Home | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 75 controls, each reached by Tab with focus showing |
| Create | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Create | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Create | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Create | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Create | A chosen control differs by more than colour | TB-DSN-06 | pass | 2 groups, each marked by more than colour |
| Create | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 12 controls, each reached by Tab with focus showing |
| Trip | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Trip | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Trip | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | 3 cards, 4 ticket stubs and 4 day stamps, each with text |
| Trip | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Trip | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Trip | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 43 controls, each reached by Tab with focus showing |
| Brief | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Brief | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Brief | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Brief | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Brief | A chosen control differs by more than colour | TB-DSN-06 | pass | no chosen control on this screen |
| Brief | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 14 controls, each reached by Tab with focus showing |
| Profile | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Profile | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Profile | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Profile | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Profile | A chosen control differs by more than colour | TB-DSN-06 | pass | 2 groups, each marked by more than colour |
| Profile | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 18 controls, each reached by Tab with focus showing |
| Asking when | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Asking when | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Asking when | The question waits with its answer slip | TB-AGT-01 | pass | the question as the headline and the dates calendar |
| Asking when | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Asking when | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Asking when | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Asking when | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 45 controls, each reached by Tab with focus showing |
| Asking nights | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Asking nights | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Asking nights | The question waits with its answer slip | TB-AGT-01 | pass | the question as the headline and the nights strip |
| Asking nights | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Asking nights | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Asking nights | A chosen control differs by more than colour | TB-DSN-06 | pass | no chosen control on this screen |
| Asking nights | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 17 controls, each reached by Tab with focus showing |
| Trip | The More actions menu opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 48 controls, each reached by Tab with focus showing |
| Trip | The More actions menu, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Home | A trip row's More line opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 78 controls, each reached by Tab with focus showing |
| Home | A trip row's More line, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Home | The drafts line opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 83 controls, each reached by Tab with focus showing |
| Home | The drafts line, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Sign out | The sign-out question is walked with the keyboard, fits a phone and Escape keeps you signed in | TB-DSN-05 | pass | Enter opens it, Tab reaches Sign out and Stay, and Escape returns to the header |
| Trip | A place's row menus open and are walked with the keyboard | TB-ITN-09 | pass | Enter on the row's options opens them; Tab reaches Details, Swap, Move, Length and Remove |
| Trip | A card is flipped and picked with the keyboard | TB-DSN-05 | pass | Enter flips the card; Enter on Pick puts the place in the plan |
| Profile | A slider is moved with the arrow keys | TB-DSN-05 | pass | the arrow key changes the pace, and its spoken value |
| Brief | The brief's steps are walked with the keyboard | TB-DSN-05 | pass | Enter on the step button moves to the next step |
| Trip | A place is moved by drag | TB-ITN-09 | pass | dragging a place onto an open slot moves it; a fixed item is not draggable |
| Trip | A place of my own offers links to check it, reached by Tab, 24 px or more, no sideways scroll at 390 and 320 px | TB-TRU-02 | pass | the closer look shows its doubt line and the Maps link, reached by Tab with focus showing |
| Trip | A stay is added, its address looked up and confirmed, and the plan shows the leg from it and the way back; the form fits 390 and 320 px | TB-FIX-07 | pass | the found address is shown and confirmed with focus on the result; day 2 starts with a leg from the stay and a day ends with the way back |
| Trip facts | Names, roles, structure and contrast (axe, the open drawer) | TB-DSN-07 | pass | no violations inside the drawer |
| Trip facts | The drawer is walked with the keyboard, and Escape returns to its button | TB-DSN-05 | pass | Tab stays in the drawer and reaches Close, the nights, the calendar, who, the pace and Cancel; Escape closes it onto its button |
| Trip facts | The drawer fits a phone | TB-DSN-04 | pass | full width at 390 and 320 px, with nothing to scroll sideways |
| Trip facts | Save waits while the drawer names the picks, and after a check that failed | TB-FAC-01 | pass | disabled while checking and after a failed check (answered 429 here, which the drawer names), with Check again; once checked again and named, the save goes through |
| Trip facts | Before saving, the drawer names the picks a change takes off their day; the save moves only those, and changes only that fact | TB-FAC-01 | pass | named and moved to Saved for later: Mori Art Museum, Nezu Museum, Shibuya Sky; the other 1 picks kept their slots; only the nights changed; saved by keyboard |
| Trip facts | The conversation says what changed in fixed words, and asks nothing again | TB-AGT-03 | pass | “You changed the nights in each city. I kept everything else you told me. Mori Art Museum, Nezu Museum and Shibuya Sky went back to Saved for later.” |
| Home | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Home | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Home | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Home | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 75 controls, none too small |
| Create | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Create | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Create | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Create | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 10 controls, none too small |
| Trip | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Trip | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Trip | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Trip | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 31 controls, none too small |
| Trip | The itinerary, opened from its bar, holds the pace and fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Brief | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Brief | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Brief | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Brief | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 14 controls, none too small |
| Profile | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Profile | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Profile | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Profile | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 18 controls, none too small |
| Asking when | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Asking when | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Asking when | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Asking when | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 46 controls, none too small |
| Asking nights | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Asking nights | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Asking nights | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Asking nights | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 18 controls, none too small |
| Trip | Nothing moves when the device asks for less motion | TB-DSN-03 | pass | loading each screen, hovering, flipping, the closer look and picking: no movement; the picked row and its postmark only fade in |
| Trip | With less motion, the picked row ends as a plain pick's row | TB-DSN-03 | pass | once the motion ends, the row is the one a fresh page draws, and the copy and the postmark are gone |
| Trip | Pointing at a card previews it in its slot | TB-DSN-02 | pass | a dashed preview in the slot: 10:55 Nezu Shrine PREVIEW Morning until 11:40. About 15 min on foot from Yanaka Ginza. |
| Trip | A card flips on click | TB-DSN-02 | pass | the card turns over, and says so to screen readers |
| Trip | A picked card visibly moves to its slot | TB-DSN-02 | pass | a copy of the card flew along an arc to its slot, and a PICKED postmark pressed onto the row |
| Trip | After the flight and the stamp, the picked row is a plain pick's row | TB-DSN-02 | pass | once the motion ends, the row is the one a fresh page draws, and the copy and the postmark are gone |
| Trip | Pointing at a card previews it in its slot | TB-DSN-02 | pass | a dashed preview in the slot: 16:37 Ueno Park PREVIEW Afternoon until 17:37. About 22 min on foot from Nezu Shrine. |
| Trip | On a phone, the picked card flies to the folded itinerary's bar and is stamped there, in sight | TB-DSN-02 | pass | postmark 74 px wide inside the bar at 755–829 px of 844 |
| Trip | A place of my own is removed from its closer look, after a confirm step, and the plan says so | TB-CRD-13 | pass | the confirm step names the place, and the plan says it was removed |

## Firefox

| Screen | Check | Requirement | Result | What was found |
| --- | --- | --- | --- | --- |
| Home | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Home | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Home | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Home | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Home | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Home | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 73 controls, each reached by Tab with focus showing |
| Create | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Create | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Create | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Create | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Create | A chosen control differs by more than colour | TB-DSN-06 | pass | 2 groups, each marked by more than colour |
| Create | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 12 controls, each reached by Tab with focus showing |
| Trip | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Trip | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Trip | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | 3 cards, 4 ticket stubs and 4 day stamps, each with text |
| Trip | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Trip | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Trip | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 43 controls, each reached by Tab with focus showing |
| Brief | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Brief | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Brief | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Brief | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Brief | A chosen control differs by more than colour | TB-DSN-06 | pass | no chosen control on this screen |
| Brief | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 14 controls, each reached by Tab with focus showing |
| Profile | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Profile | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Profile | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Profile | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Profile | A chosen control differs by more than colour | TB-DSN-06 | pass | 2 groups, each marked by more than colour |
| Profile | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 18 controls, each reached by Tab with focus showing |
| Asking when | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Asking when | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Asking when | The question waits with its answer slip | TB-AGT-01 | pass | the question as the headline and the dates calendar |
| Asking when | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Asking when | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Asking when | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Asking when | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 45 controls, each reached by Tab with focus showing |
| Asking nights | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Asking nights | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Asking nights | The question waits with its answer slip | TB-AGT-01 | pass | the question as the headline and the nights strip |
| Asking nights | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Asking nights | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Asking nights | A chosen control differs by more than colour | TB-DSN-06 | pass | no chosen control on this screen |
| Asking nights | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 17 controls, each reached by Tab with focus showing |
| Trip | The More actions menu opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 48 controls, each reached by Tab with focus showing |
| Trip | The More actions menu, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Home | A trip row's More line opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 76 controls, each reached by Tab with focus showing |
| Home | A trip row's More line, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Home | The drafts line opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 81 controls, each reached by Tab with focus showing |
| Home | The drafts line, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Sign out | The sign-out question is walked with the keyboard, fits a phone and Escape keeps you signed in | TB-DSN-05 | pass | Enter opens it, Tab reaches Sign out and Stay, and Escape returns to the header |
| Trip | A place's row menus open and are walked with the keyboard | TB-ITN-09 | pass | Enter on the row's options opens them; Tab reaches Details, Swap, Move, Length and Remove |
| Trip | A card is flipped and picked with the keyboard | TB-DSN-05 | pass | Enter flips the card; Enter on Pick puts the place in the plan |
| Profile | A slider is moved with the arrow keys | TB-DSN-05 | pass | the arrow key changes the pace, and its spoken value |
| Brief | The brief's steps are walked with the keyboard | TB-DSN-05 | pass | Enter on the step button moves to the next step |
| Trip | A place is moved by drag | TB-ITN-09 | pass | dragging a place onto an open slot moves it; a fixed item is not draggable |
| Trip | A place of my own offers links to check it, reached by Tab, 24 px or more, no sideways scroll at 390 and 320 px | TB-TRU-02 | pass | the closer look shows its doubt line and the Maps link, reached by Tab with focus showing |
| Trip | A stay is added, its address looked up and confirmed, and the plan shows the leg from it and the way back; the form fits 390 and 320 px | TB-FIX-07 | pass | the found address is shown and confirmed with focus on the result; day 2 starts with a leg from the stay and a day ends with the way back |
| Trip facts | Names, roles, structure and contrast (axe, the open drawer) | TB-DSN-07 | pass | no violations inside the drawer |
| Trip facts | The drawer is walked with the keyboard, and Escape returns to its button | TB-DSN-05 | pass | Tab stays in the drawer and reaches Close, the nights, the calendar, who, the pace and Cancel; Escape closes it onto its button |
| Trip facts | The drawer fits a phone | TB-DSN-04 | pass | full width at 390 and 320 px, with nothing to scroll sideways |
| Trip facts | Save waits while the drawer names the picks, and after a check that failed | TB-FAC-01 | pass | disabled while checking and after a failed check (answered 429 here, which the drawer names), with Check again; once checked again and named, the save goes through |
| Trip facts | Before saving, the drawer names the picks a change takes off their day; the save moves only those, and changes only that fact | TB-FAC-01 | pass | named and moved to Saved for later: Mori Art Museum, Nezu Museum, Shibuya Sky; the other 1 picks kept their slots; only the nights changed; saved by keyboard |
| Trip facts | The conversation says what changed in fixed words, and asks nothing again | TB-AGT-03 | pass | “You changed the nights in each city. I kept everything else you told me. Mori Art Museum, Nezu Museum and Shibuya Sky went back to Saved for later.” |
| Home | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Home | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Home | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Home | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 73 controls, none too small |
| Create | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Create | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Create | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Create | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 10 controls, none too small |
| Trip | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Trip | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Trip | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Trip | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 31 controls, none too small |
| Trip | The itinerary, opened from its bar, holds the pace and fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Brief | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Brief | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Brief | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Brief | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 14 controls, none too small |
| Profile | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Profile | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Profile | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Profile | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 18 controls, none too small |
| Asking when | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Asking when | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Asking when | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Asking when | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 46 controls, none too small |
| Asking nights | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Asking nights | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Asking nights | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Asking nights | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 18 controls, none too small |
| Trip | Nothing moves when the device asks for less motion | TB-DSN-03 | pass | loading each screen, hovering, flipping, the closer look and picking: no movement; the picked row and its postmark only fade in |
| Trip | With less motion, the picked row ends as a plain pick's row | TB-DSN-03 | pass | once the motion ends, the row is the one a fresh page draws, and the copy and the postmark are gone |
| Trip | Pointing at a card previews it in its slot | TB-DSN-02 | pass | a dashed preview in the slot: 10:55 Nezu Shrine PREVIEW Morning until 11:40. About 15 min on foot from Yanaka Ginza. |
| Trip | A card flips on click | TB-DSN-02 | pass | the card turns over, and says so to screen readers |
| Trip | A picked card visibly moves to its slot | TB-DSN-02 | pass | a copy of the card flew along an arc to its slot, and a PICKED postmark pressed onto the row |
| Trip | After the flight and the stamp, the picked row is a plain pick's row | TB-DSN-02 | pass | once the motion ends, the row is the one a fresh page draws, and the copy and the postmark are gone |
| Trip | Pointing at a card previews it in its slot | TB-DSN-02 | pass | a dashed preview in the slot: 16:37 Ueno Park PREVIEW Afternoon until 17:37. About 22 min on foot from Nezu Shrine. |
| Trip | On a phone, the picked card flies to the folded itinerary's bar and is stamped there, in sight | TB-DSN-02 | pass | postmark 74 px wide inside the bar at 755–829 px of 844 |
| Trip | A place of my own is removed from its closer look, after a confirm step, and the plan says so | TB-CRD-13 | pass | the confirm step names the place, and the plan says it was removed |

## WebKit

| Screen | Check | Requirement | Result | What was found |
| --- | --- | --- | --- | --- |
| Home | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Home | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Home | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Home | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Home | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Home | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 75 controls, each reached by Tab with focus showing |
| Create | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Create | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Create | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Create | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Create | A chosen control differs by more than colour | TB-DSN-06 | pass | 2 groups, each marked by more than colour |
| Create | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 12 controls, each reached by Tab with focus showing |
| Trip | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Trip | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Trip | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | 3 cards, 4 ticket stubs and 4 day stamps, each with text |
| Trip | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Trip | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Trip | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 43 controls, each reached by Tab with focus showing |
| Brief | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Brief | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Brief | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Brief | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Brief | A chosen control differs by more than colour | TB-DSN-06 | pass | no chosen control on this screen |
| Brief | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 14 controls, each reached by Tab with focus showing |
| Profile | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Profile | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Profile | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Profile | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Profile | A chosen control differs by more than colour | TB-DSN-06 | pass | 2 groups, each marked by more than colour |
| Profile | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 18 controls, each reached by Tab with focus showing |
| Asking when | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Asking when | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Asking when | The question waits with its answer slip | TB-AGT-01 | pass | the question as the headline and the dates calendar |
| Asking when | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Asking when | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Asking when | A chosen control differs by more than colour | TB-DSN-06 | pass | 1 groups, each marked by more than colour |
| Asking when | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 45 controls, each reached by Tab with focus showing |
| Asking nights | Text contrast is AA (axe, desktop) | TB-DSN-06 | pass | no contrast violation |
| Asking nights | Names, roles and structure (axe, desktop) | TB-DSN-07 | pass | no violation |
| Asking nights | The question waits with its answer slip | TB-AGT-01 | pass | the question as the headline and the nights strip |
| Asking nights | Pictures, stamps, ticket stubs and cards have text for screen readers | TB-DSN-07 | pass | every picture and icon is named or hidden |
| Asking nights | Paper background and serif headings | TB-DSN-01 | pass | the page is on paper and its heading is in the serif |
| Asking nights | A chosen control differs by more than colour | TB-DSN-06 | pass | no chosen control on this screen |
| Asking nights | Tab reaches every control, focus shows, nothing is click-only | TB-DSN-05 | pass | 17 controls, each reached by Tab with focus showing |
| Trip | The More actions menu opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 48 controls, each reached by Tab with focus showing |
| Trip | The More actions menu, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Home | A trip row's More line opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 78 controls, each reached by Tab with focus showing |
| Home | A trip row's More line, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Home | The drafts line opens with Enter, and Tab reaches what is inside | TB-DSN-05 | pass | 83 controls, each reached by Tab with focus showing |
| Home | The drafts line, opened, fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Sign out | The sign-out question is walked with the keyboard, fits a phone and Escape keeps you signed in | TB-DSN-05 | pass | Enter opens it, Tab reaches Sign out and Stay, and Escape returns to the header |
| Trip | A place's row menus open and are walked with the keyboard | TB-ITN-09 | pass | Enter on the row's options opens them; Tab reaches Details, Swap, Move, Length and Remove |
| Trip | A card is flipped and picked with the keyboard | TB-DSN-05 | pass | Enter flips the card; Enter on Pick puts the place in the plan |
| Profile | A slider is moved with the arrow keys | TB-DSN-05 | pass | the arrow key changes the pace, and its spoken value |
| Brief | The brief's steps are walked with the keyboard | TB-DSN-05 | pass | Enter on the step button moves to the next step |
| Trip | A place is moved by drag | TB-ITN-09 | pass | dragging a place onto an open slot moves it; a fixed item is not draggable |
| Trip | A place of my own offers links to check it, reached by Tab, 24 px or more, no sideways scroll at 390 and 320 px | TB-TRU-02 | pass | the closer look shows its doubt line and the Maps link, reached by Tab with focus showing |
| Trip | A stay is added, its address looked up and confirmed, and the plan shows the leg from it and the way back; the form fits 390 and 320 px | TB-FIX-07 | pass | the found address is shown and confirmed with focus on the result; day 2 starts with a leg from the stay and a day ends with the way back |
| Trip facts | Names, roles, structure and contrast (axe, the open drawer) | TB-DSN-07 | pass | no violations inside the drawer |
| Trip facts | The drawer is walked with the keyboard, and Escape returns to its button | TB-DSN-05 | pass | Tab stays in the drawer and reaches Close, the nights, the calendar, who, the pace and Cancel; Escape closes it onto its button |
| Trip facts | The drawer fits a phone | TB-DSN-04 | pass | full width at 390 and 320 px, with nothing to scroll sideways |
| Trip facts | Save waits while the drawer names the picks, and after a check that failed | TB-FAC-01 | pass | disabled while checking and after a failed check (answered 429 here, which the drawer names), with Check again; once checked again and named, the save goes through |
| Trip facts | Before saving, the drawer names the picks a change takes off their day; the save moves only those, and changes only that fact | TB-FAC-01 | pass | named and moved to Saved for later: Mori Art Museum, Nezu Museum, Shibuya Sky; the other 1 picks kept their slots; only the nights changed; saved by keyboard |
| Trip facts | The conversation says what changed in fixed words, and asks nothing again | TB-AGT-03 | pass | “You changed the nights in each city. I kept everything else you told me. Mori Art Museum, Nezu Museum and Shibuya Sky went back to Saved for later.” |
| Home | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Home | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Home | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Home | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 75 controls, none too small |
| Create | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Create | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Create | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Create | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 10 controls, none too small |
| Trip | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Trip | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Trip | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Trip | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 31 controls, none too small |
| Trip | The itinerary, opened from its bar, holds the pace and fits 390 and 320 px | TB-DSN-04 | pass | no sideways scrolling and no control under 24 by 24 px |
| Brief | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Brief | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Brief | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Brief | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 14 controls, none too small |
| Profile | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Profile | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Profile | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Profile | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 18 controls, none too small |
| Asking when | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Asking when | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Asking when | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Asking when | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 46 controls, none too small |
| Asking nights | Text contrast is AA (axe, phone) | TB-DSN-06 | pass | no contrast violation |
| Asking nights | Names, roles and structure (axe, phone) | TB-DSN-07 | pass | no violation |
| Asking nights | No sideways scrolling at 390 and 320 px | TB-DSN-04 | pass | the page fits both widths |
| Asking nights | Touch targets are at least 24 by 24 px | TB-DSN-04 | pass | 18 controls, none too small |
| Trip | Nothing moves when the device asks for less motion | TB-DSN-03 | pass | loading each screen, hovering, flipping, the closer look and picking: no movement; the picked row and its postmark only fade in |
| Trip | With less motion, the picked row ends as a plain pick's row | TB-DSN-03 | pass | once the motion ends, the row is the one a fresh page draws, and the copy and the postmark are gone |
| Trip | Pointing at a card previews it in its slot | TB-DSN-02 | pass | a dashed preview in the slot: 10:55 Nezu Shrine PREVIEW Morning until 11:40. About 15 min on foot from Yanaka Ginza. |
| Trip | A card flips on click | TB-DSN-02 | pass | the card turns over, and says so to screen readers |
| Trip | A picked card visibly moves to its slot | TB-DSN-02 | pass | a copy of the card flew along an arc to its slot, and a PICKED postmark pressed onto the row |
| Trip | After the flight and the stamp, the picked row is a plain pick's row | TB-DSN-02 | pass | once the motion ends, the row is the one a fresh page draws, and the copy and the postmark are gone |
| Trip | Pointing at a card previews it in its slot | TB-DSN-02 | pass | a dashed preview in the slot: 16:37 Ueno Park PREVIEW Afternoon until 17:37. About 22 min on foot from Nezu Shrine. |
| Trip | On a phone, the picked card flies to the folded itinerary's bar and is stamped there, in sight | TB-DSN-02 | pass | postmark 74 px wide inside the bar at 755–829 px of 844 |
| Trip | A place of my own is removed from its closer look, after a confirm step, and the plan says so | TB-CRD-13 | pass | the confirm step names the place, and the plan says it was removed |
