export type Question = {
  /** The part of the address that leads to it: /questions#my-choice. */
  id: string;
  question: string;
  answer: string;
  /** What makes the answer true (docs/requirements.md). Not shown. */
  requirements: string[];
};

/**
 * How the site behaves, in short answers (TB-ACC-04). Each one is true of the
 * product today: change it in the same commit as what it describes.
 */
export const questionsFor = (today: {
  signUpsOpen: boolean;
  samplePlaces: boolean;
}): { title: string; questions: Question[] }[] => [
  {
    title: "Your plan",
    questions: [
      {
        id: "two-ways",
        question: "What is the difference between the two ways to plan?",
        answer:
          "When we plan together, I ask, suggest up to three places for each part of a day, and you pick. With a Quick plan you fill in a short form and I fill the days. You then get a report of what I assumed and what I could not fit, and you can change what I chose.",
        requirements: ["TB-AGT-09", "TB-CRD-01", "TB-QPL-01", "TB-QPL-10"],
      },
      {
        id: "my-choice",
        question: "What counts as my own choice?",
        answer:
          "A place you found or entered yourself, or a suggestion you picked. A place that a Quick plan chose is not your choice, even after you move it, and I don’t learn your taste from it.",
        requirements: ["TB-RSN-05", "TB-MEM-08"],
      },
      {
        id: "booked",
        question: "Will you change what I have already booked?",
        answer:
          "No. What you enter as decided stays as you entered it, and I plan around it. If two things clash, I tell you and you choose. I don’t book or cancel anything for you.",
        requirements: ["TB-FIX-03", "TB-FIX-04", "TB-FIX-06"],
      },
      {
        id: "undo",
        question: "Can I undo a change?",
        answer:
          "Yes. Every change to the plan is saved, and Undo takes back the last one.",
        requirements: ["TB-ITN-12"],
      },
    ],
  },
  {
    title: "What I know about you",
    questions: [
      {
        id: "remember",
        question: "What do you remember about me?",
        answer:
          "Your trips, and what you told me while we planned them. From one trip to the next I carry what you added to your Profile or asked me to remember, and tastes that showed in at least two finished trips. Your Profile lists what I carry, with where it came from. You can change or remove each entry there, and then I no longer carry it to new trips.",
        requirements: ["TB-AGT-13", "TB-MEM-01", "TB-MEM-08", "TB-MEM-11"],
      },
      {
        id: "allergy",
        question: "Is a place you suggest safe for my allergy?",
        answer:
          "I can’t promise that. I don’t suggest a place to eat whose listing goes against your rules, and I mark the ones whose listing doesn’t say. Always check with the place itself before you eat there.",
        requirements: ["TB-MEM-05"],
      },
    ],
  },
  {
    title: "The places",
    questions: [
      {
        id: "real-places",
        question: "Are the places real?",
        answer: today.samplePlaces
          ? "Not yet. For now they are samples, not real listings. Their hours and positions are examples, so don’t travel by them. A trip with sample places says so under its name."
          : "Yes. They come from a place-data provider, or you entered them yourself. What I don’t know about a place, I show as unknown.",
        requirements: today.samplePlaces
          ? ["TB-DSN-11"]
          : ["TB-TRU-01", "TB-TRU-05"],
      },
      {
        id: "why-this-place",
        question: "Why did you suggest this place?",
        answer:
          "Turn its card over: the back says why it suits you and your trip. To ask where a fact about a place comes from, use the form on your Profile. The answer comes by email.",
        requirements: ["TB-CRD-03", "TB-RSN-01", "TB-TRU-07"],
      },
      {
        id: "times",
        question: "Are the times exact?",
        answer:
          "No. Travel times and visit lengths are estimates. Check your tickets, the opening hours and the way to the airport yourself before you go.",
        requirements: ["TB-TRU-05", "TB-ITN-20", "TB-ITN-23"],
      },
    ],
  },
  ...(today.signUpsOpen
    ? []
    : [
        {
          title: "Your account",
          questions: [
            {
              id: "account",
              question: "Why can’t I make an account?",
              answer:
                "TravleBuddy isn’t open yet. You can look through a sample trip. If you already have an account, you can sign in as before.",
              requirements: ["TB-ACC-03"],
            },
          ],
        },
      ]),
];
