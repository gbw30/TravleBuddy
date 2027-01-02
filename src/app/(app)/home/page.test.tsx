import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import HomePage from "./page";

const mocks = vi.hoisted(() => ({ listTrips: vi.fn(), getTrip: vi.fn() }));
vi.mock("@/features/trips", () => mocks);
const places = vi.hoisted(() => ({ usesSamplePlaces: vi.fn(() => true) }));
vi.mock("@/features/places", () => places);
vi.mock("@/lib/authorization", () => ({ requireUser: async () => "user" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const trip = (id: string, cities: string[]) => ({
  id,
  title: "New trip",
  revision: 1,
  archived: false,
  state: "planning",
  cities,
  startDate: null,
  endDate: null,
  missingFacts: ["when", "who"],
  commitmentCount: 0,
});

describe("Home wording", () => {
  it("speaks of an unnamed trip and names a card after its city", async () => {
    mocks.listTrips.mockResolvedValue([trip("a", []), trip("b", ["Lisbon"])]);
    const html = renderToStaticMarkup(await HomePage());

    expect(html).toContain(
      'Your next trip is waiting on <em class="pen">two answers.</em>',
    );
    expect(html).toContain("Start another trip");
    expect(html).toMatch(/href="\/trips\/b">Lisbon<\/a>/);
    // The title stays the rename field's value only; no visible "New trip".
    expect(html).not.toMatch(/>New trip[.<]/);
  });
});

describe("Home without a trip", () => {
  const draft = {
    ...trip("x", []),
    missingFacts: ["where", "when", "who", "budget"],
  };
  const home = async (trips: unknown[]) => {
    mocks.listTrips.mockResolvedValue(trips);
    return renderToStaticMarkup(await HomePage());
  };

  it("shows the sample day and calls for the first trip, twice", async () => {
    const html = await home([]);
    expect(html).toContain('data-qa="sample-day"');
    expect(
      html.match(/href="\/trips\/new">Plan your first trip<\/a>/g),
    ).toHaveLength(2);
  });

  it("does not call it the first trip when others are archived", async () => {
    const html = await home([{ ...trip("a", ["Lisbon"]), archived: true }]);
    expect(html.match(/>Plan a trip<\/a>/g)).toHaveLength(2);
    expect(html).not.toContain("first trip");
    expect(html).toContain("Archived trips (1)");
  });

  it("warns about sample places only while the site uses them", async () => {
    const warning = "For now the places are samples";
    expect(await home([])).toContain(warning);
    places.usesSamplePlaces.mockReturnValueOnce(false);
    expect(await home([])).not.toContain(warning);
  });

  it("leaves someone with only an empty draft where they were", async () => {
    const html = await home([draft]);
    expect(html).not.toContain('data-qa="sample-day"');
    expect(html).toContain("Your next trip is waiting on");
  });
});

describe("Home grouping", () => {
  it("shows four cards, rows for the rest and folds untouched drafts", async () => {
    mocks.listTrips.mockResolvedValue([
      ...["a", "b", "c", "d", "e", "f"].map((id) => trip(id, ["Lisbon"])),
      // Answered in part: not an untouched draft, so it keeps a row.
      trip("z", []),
      ...["x", "y"].map((id) => ({
        ...trip(id, []),
        missingFacts: ["where", "when", "who", "budget"],
      })),
    ]);
    const html = renderToStaticMarkup(await HomePage());
    const [cards, all] = html.split('id="all-trips-heading"');

    expect(cards).toContain('href="/trips/e"');
    expect(cards).not.toContain('href="/trips/f"');
    expect(all).toContain('href="/trips/f"');
    expect(all).toContain('More<span class="sr-only"> for Lisbon</span>');
    expect(all).toContain('href="/trips/z">Unnamed trip</a>');
    expect(all).toContain("2 drafts not started");
    expect(all).toContain('href="/trips/y">Draft 2</a>');
    // The photograph at the top first, then the small ones, each named once.
    expect(html).toMatch(
      /Photos: <a [^>]*>Miguel Vieira<\/a>, <a [^>]*>CC BY 2\.0<\/a>; <a [^>]*>Sonse<\/a>, <a [^>]*>CC BY 2\.0<\/a><\/p>/,
    );
  });
});

describe("Home's travel papers", () => {
  const show = async (...trips: object[]) => {
    mocks.listTrips.mockResolvedValue(trips);
    return renderToStaticMarkup(await HomePage());
  };
  const dated = (id: string, city: string, state = "planning") => ({
    ...trip(id, [city]),
    state,
    startDate: "2027-05-10",
    endDate: "2027-05-13",
  });

  it("shows the city's own photograph, its day on a postmark and its ticket", async () => {
    mocks.getTrip.mockResolvedValueOnce({
      commitments: [
        {
          kind: "TRANSPORT",
          title: "Flight · Osaka → Tokyo",
          date: "2027-05-10",
          startTime: "07:10",
        },
      ],
    });
    const html = await show(dated("a", "Tokyo"));
    expect(html).toContain("tokyo-shinjuku-wide.jpg");
    expect(html).toContain(">10 May</b>");
    expect(html).toContain("10–13 May 2027. Nothing is booked yet.");
    expect(html).toContain("Flight, Osaka to Tokyo");
    expect(html).toContain("Monday 10 May 2027");
    expect(html).not.toContain('data-qa="luggage-tag"');
  });

  it("hangs the city's tag on a picture of the journey where it has no photograph", async () => {
    const html = await show(dated("a", "Ljubljana"));
    expect(html).toMatch(/journey-(wing|rails)-wide\.jpg/);
    expect(html).toMatch(
      /data-qa="luggage-tag"[\s\S]*>Ljubljana<\/p><p>10–13 May 2027<\/p><p>3 nights<\/p>/,
    );
    expect(html).not.toContain(">10 May</b>");
  });

  it("counts on the tag the nights slept, one more after a flight back over the date line (#126)", async () => {
    const at = (name: string, timeZone: string, nights: number) => ({
      city: { name, country: "", timeZone },
      nights,
    });
    const dates = { startDate: "2027-03-01", endDate: "2027-03-06" };
    mocks.getTrip.mockResolvedValueOnce({
      facts: {
        cities: [
          at("Auckland", "Pacific/Auckland", 2),
          at("Honolulu", "Pacific/Honolulu", 3),
        ],
        lengthNights: null,
        ...dates,
      },
      commitments: [
        {
          id: "back",
          kind: "TRANSPORT",
          title: "Flight · Auckland → Honolulu",
          date: "2027-03-03",
          startTime: "10:00",
          endDate: "2027-03-02",
          endTime: "20:00",
          transport: {
            mode: "FLIGHT",
            origin: "Auckland",
            destination: "Honolulu",
            originZone: "Pacific/Auckland",
            destinationZone: "Pacific/Honolulu",
          },
        },
      ],
    });
    const trip = { ...dated("a", "Auckland"), ...dates };
    expect(await show(trip)).toContain("<p>6 nights</p>");
  });

  it("says in words that a trip is past, and stamps it as visited", async () => {
    const html = await show(
      dated("a", "Ljubljana"),
      dated("b", "Kyoto", "past"),
    );
    expect(html).toMatch(/aria-hidden="true"[^>]*>(<span[^>]*>)Visited</);
    expect(html).toContain("Past, 10–13 May 2027");
  });

  it("says that the dates are open when only a month and a length are known", async () => {
    const open = { ...trip("a", ["Tokyo"]), missingFacts: [] };
    expect(await show(open)).toContain("Dates to be set. Nothing is booked");
    // When the dates are still asked for, the line says so once.
    expect(await show(trip("a", ["Tokyo"]))).not.toContain("Dates to be set");
  });

  it("names a second city beside the dates of the whole trip", async () => {
    const two = { ...dated("a", "Ljubljana"), cities: ["Ljubljana", "Zagreb"] };
    expect(await show(two)).toMatch(
      />Ljubljana<\/p><p>and Zagreb<\/p><p>10–13 May 2027<\/p>/,
    );
  });

  it("shows a set time as a ticket, and never a window such as a check-in", async () => {
    mocks.getTrip.mockResolvedValueOnce({
      commitments: [
        {
          id: "h",
          kind: "STAY",
          title: "Hotel Gracery",
          date: "2027-05-10",
          startTime: "15:00",
          endTime: null,
          timeShape: null,
        },
      ],
    });
    const html = await show(dated("a", "Tokyo"));
    expect(html).not.toContain('data-qa="ticket-stub"');
    expect(html).not.toContain("Hotel Gracery");
  });
});
