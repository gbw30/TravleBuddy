# Design Principles

Status: operational
Authority: How to design, build and judge any screen of TravleBuddy
Related: [PRD section 15](../prd.md#15-visual-and-interaction-design), [requirements](../requirements.md) TB-DSN and TB-LND, [prototype review and design tokens](prototype-review.md), [design checks](../quality/design-checks.md)
Last reviewed: 2027-01-01

Read this before any work on a screen: a page, a component, a colour, a movement or a sentence. The requirements say what must be true. This page says how to get there and how to tell whether it is good.

Each rule comes from one of three sources, and says which: **D** the developer decided it, **R** research on other sites supports it, **C** a check or review found a fault that it prevents.

## How a screen gets made

1. **Look at what exists.** Open the screen on the running site, at laptop and phone size. Write down what works and what the developer already likes. A redesign keeps those. (D: "I want you to improve instead of regress.")
2. **Look outside.** Study three to five successful products past their first screen, and name the one relationship you take from each. Never copy a brand.
3. **Show it before building it.** A new look is a mockup of the whole page, scrolling, on real content, with a film where it moves. Loose stills were rejected. Up to five clearly different pitches for a large change, each with its catch, and one recommendation. (D)
4. **Build the approved one,** and show it on the real site early. Polish after the developer has seen it, not before.
5. **Check it,** by the list at the end. A main screen gets one independent review, not hours of extra checks. (D)

## The look

- **One calm palette.** One light neutral, one dark, one accent. More colour comes from photographs and from light, such as the sky, and from things that have a colour in life. No bright fields side by side, no printed wave or tile patterns. (D, R)
- **Real things.** Photographs, tickets, cards, stamps, a letter. An object has a job in the story or it goes. A repeated placeholder gradient was the strongest sign of carelessness in the first prototype. (D)
- **Behind the sign-in, one photograph and a few travel papers.** The photograph lies across the top, and nothing is written on it. A ticket means booked, a postmark a city and its day, a postage stamp the kind of place, a luggage tag a city or a fact the traveller told us, a dashed edge something still open. Each fact is also there as text. A paper thing without a fact goes. (D, 2027-01-01)
- **One thing leads.** Each screen has one large headline, one subject and one main action. Everything else is quieter. (R)
- **Few highlighted words.** Italics, bold and the accent colour lose their force as a pattern. The landing page highlights one word, twice. Not zero: a page with no emphasis is flat. (D)
- **Cards stand out from what they lie on,** by light, shadow and an edge. (D)
- **Calm is not bland.** When you take away a pattern that looks generated, put something better in its place: a stronger photograph, a truer sentence, a movement with a reason. (D)

## Signs of a generated page

Any one is fine with a reason. Several together, or one repeated down the page, is the fault. Ask of each: would I choose this if I had never seen another page?

- Purple gradients, glowing blobs, sparkles, a blinking green dot, a "Now in beta" pill
- Cream with a high-contrast serif and a terracotta accent. That is our own starting point, so it needs the sky, the photographs and the paper objects to be ours
- One word in italics or colour in every headline
- A tiny capital or typewriter label above every heading; dots between short facts; 01, 02, 03
- Three icons in three cards; a card in a card; a coloured line down the left of a card
- An arrow on every button; everything fading in
- Letters squeezed too tight; two-word sentences; words such as "seamless"; numbers nobody measured

This list is part research, part opinion. People are poor at telling generated work from other work, so weigh such a remark point by point, against evidence, before changing anything. (R)

## Movement

- **The visitor sets the pace.** Never take over the scrolling. A scene stays put for longer than one flick of a trackpad, about 700 px of scrolling or more, and its movement eases after the scroll instead of jumping with it. (D, C)
- **Movement belongs to a thing.** The plane flies, a card lands in the day, a board flips. Text does not float in for effect. (D)
- **It ends.** What moves by itself stops within five seconds of the last scroll. (C)
- **The page is finished without it.** The server sends the end state. Reduced motion, no script, paper and small windows show the same content, complete. (C)

## Words and actions

- The main action stands under the headline, and again at the end. All 14 product sites measured on 2026-12-28 put it there. The top right holds a second, smaller way in. (D, R)
- Say what the traveller gets. "Features coming soon" instead of a list of limits, but only what is planned, and never a claim the product does not meet. (D)
- One question at a time, in plain sentences. No labels from the inside of the system. (D)
- Mark sample content as a sample. (D)
- A disclaimer that holds for the whole page is one line. One that holds for a single thing stands under that thing. Samples are for now: the real product shows real places with real references, and then their line goes. (D, 2027-01-01)

## Faults we made, so nobody makes them again

| Fault                                                                         | What prevents it                                                                                                                                              |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| White text lost on a busy photograph                                          | Text over a photograph gets its own card or panel                                                                                                             |
| Evening text at 1.8:1 over painted clouds, while every automatic check passed | Automatic checks cannot see a canvas or a photograph. Hide the text, take a picture, and measure the pixels behind each line, at several points of the scroll |
| Turning the phone or switching motion off threw the reader to another place   | Keep the reader's place through every change of layout, and test it in the middle of the page                                                                 |
| Zooming to 200% made the type smaller                                         | Never size type from the height of the window alone                                                                                                           |
| Keyboard focus landed on something off the screen                             | Tab through the page in both directions, also with wide letter spacing                                                                                        |
| Every frame restyled the whole page                                           | A value that changes per frame is a registered property that is not inherited                                                                                 |
| The first view loaded photographs from far down the page                      | `loading="lazy"` on every image below the first screen, and no prefetch of heavy pages                                                                        |

## Before you call it done

- [ ] It meets TB-DSN, and TB-LND on the landing page
- [ ] Looked at with your own eyes at 1440 by 900, 390 by 844 and 320 wide, from top to bottom
- [ ] Chromium, Firefox and WebKit: `npm run quality:design`; the landing page also has the "public pages" tests in `e2e/prototype.spec.ts`
- [ ] Keyboard only, reduced motion, 200% zoom, no script, print
- [ ] Contrast measured on the pixels wherever text lies on something painted or photographed
- [ ] Every photograph credited in `public/prototype/photos/CREDITS.md` and on the page
- [ ] The weakest part of the screen compared with a site we admire, and improved
- [ ] The developer has seen it
