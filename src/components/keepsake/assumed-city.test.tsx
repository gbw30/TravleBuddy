import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  AssumedCity,
  PlanEntry,
  PlanView,
} from "@/features/itinerary/contracts";
import {
  commitmentInputSchema,
  type CommitmentDto,
} from "@/features/trips/contracts";

import { changeTrip } from "@/lib/trip-api";

import {
  CityCorrections,
  inCity,
  isMovingRow,
  saveInCity,
} from "./assumed-city";
import { PlanItinerary } from "./plan-itinerary";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const dinner: CommitmentDto = {
  id: "dinner",
  kind: "RESERVATION",
  title: "Dinner",
  date: "2027-03-02",
  startTime: "21:15",
  endDate: null,
  endTime: null,
  timeShape: null,
  reference: "AB12",
  note: "By the window",
  located: null,
  transport: null,
};
const assumed: AssumedCity = {
  city: "Auckland",
  other: "Honolulu",
  date: "2027-03-02",
  byNote: true,
};
type Decided = Extract<PlanEntry, { type: "commitment" }>;

function shown(
  over: Partial<Decided>,
  { readOnly = false, spread = false, provided = true } = {},
) {
  const view: PlanView = {
    blockers: [],
    pace: "balanced",
    provisionalDates: false,
    shelf: [],
    unplaced: [],
    days: [
      {
        day: 2,
        date: "2027-03-02",
        city: "Auckland",
        stayNote: null,
        returnNote: null,
        entries: [
          {
            type: "commitment",
            city: "Auckland",
            commitmentId: "dinner",
            commitmentKind: "RESERVATION",
            title: "Dinner",
            start: "21:15",
            minutes: 90,
            slotId: null,
            ticket: null,
            ...over,
          },
        ],
      },
    ],
  };
  const plan = (
    <PlanItinerary
      view={view}
      chosen={{}}
      focusSlotId={null}
      readOnly={readOnly}
      spread={spread}
      onFocus={vi.fn()}
      onMove={vi.fn()}
      onRemove={vi.fn()}
      onLook={vi.fn()}
      onMinutes={vi.fn()}
      onTransfer={vi.fn()}
    />
  );
  return renderToStaticMarkup(
    provided ? (
      <CityCorrections tripId="t" commitments={[dinner]}>
        {plan}
      </CityCorrections>
    ) : (
      plan
    ),
  ).replaceAll("<!-- -->", "");
}
const line = "I put this in Auckland. You are in both cities on 2 March.";

describe("a booking whose city the plan assumed (TB-ITN-26)", () => {
  it("says so on its row with a button for the other city, in the list and the finished plan", () => {
    for (const spread of [false, true]) {
      const html = shown({ assumed }, { spread });
      expect(html.split(line)).toHaveLength(2);
      expect(html).toContain('aria-label="It is in Honolulu: Dinner"');
      expect(html).toMatch(/<button[^>]*>It is in Honolulu<\/button>/);
    }
  });

  it("says so on a row with a window of time too", () => {
    const window = {
      shape: "ANY" as const,
      from: null,
      to: null,
      name: "Dinner",
    };
    expect(shown({ assumed, window })).toContain(line);
  });

  it("says nothing on any other row", () => {
    expect(shown({})).not.toContain("assumed-city");
  });

  it("offers no button in an archived trip, or where the trip isn't at hand", () => {
    for (const how of [{ readOnly: true }, { provided: false }]) {
      const html = shown({ assumed }, how);
      expect(html).toContain(line);
      expect(html).not.toContain("It is in Honolulu");
    }
  });

  it("says where to change it when a note can't", () => {
    const fixed = { ...assumed, byNote: false };
    const booking = shown({ assumed: fixed });
    expect(booking).not.toContain("It is in Honolulu");
    expect(booking).toContain(
      "If it is in Honolulu, name only that city in its title and note, under Already decided.",
    );
    expect(shown({ assumed: fixed, commitmentKind: "TRANSPORT" })).toContain(
      "If it leaves from Honolulu, say so under Already decided.",
    );
  });
});

describe("the change the button saves", () => {
  it("adds the city to the note and keeps all the rest", () => {
    const stay: CommitmentDto = {
      ...dinner,
      kind: "STAY",
      endDate: "2027-03-03",
      endTime: "07:00",
      timeShape: "AFTER",
      note: null,
      located: {
        latitude: 1,
        longitude: 2,
        ref: "node/1",
        address: "1 Street",
      },
    };
    for (const item of [dinner, stay, { ...dinner, timeShape: undefined }]) {
      const saved = commitmentInputSchema.parse(inCity(item, "Honolulu"));
      expect(saved).toMatchObject({
        kind: item.kind,
        title: item.title,
        date: item.date,
        startTime: item.startTime,
        endDate: item.endDate,
        endTime: item.endTime,
        timeShape: item.timeShape ?? null,
        reference: "AB12",
        located: item.located,
        note: item.note ? "By the window. In Honolulu" : "In Honolulu",
      });
    }
  });
});

describe("what the button saves over (TB-SYS-07)", () => {
  // A server with one booking, which takes only its newest revision.
  function server() {
    const trip = { revision: 5, dinner };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_path: string, init: { method: string; body?: string }) => {
        if (init.method === "GET") {
          const { revision, dinner } = trip;
          return Response.json({ brief: { revision, commitments: [dinner] } });
        }
        const sent = JSON.parse(init.body!);
        if (sent.expectedRevision !== trip.revision)
          return Response.json({ error: "stale_revision" }, { status: 409 });
        trip.revision += 1;
        trip.dinner = { ...trip.dinner, ...sent.commitment };
        return Response.json({ data: {}, revision: trip.revision });
      }),
    );
    return trip;
  }
  afterEach(() => vi.unstubAllGlobals());

  it("saves after a pick or a build in the same visit, and lets the next pick through", async () => {
    const trip = server();
    const pick = () => changeTrip("a", 5, "POST", { action: {} }, "/plan");
    expect((await pick()).ok).toBe(true);
    // Another tab's build, which this tab hasn't heard of.
    trip.revision = 9;
    expect(await saveInCity("a", dinner, "Honolulu")).toMatchObject({
      ok: true,
    });
    expect(trip.dinner.note).toBe("By the window. In Honolulu");
    expect((await pick()).ok).toBe(true);
  });

  it("never puts the page's copy over a newer edit, and says so", async () => {
    const trip = server();
    const edit = { commitment: { startTime: "22:30" } };
    await changeTrip("b", 5, "PATCH", edit, "/commitments/dinner");
    expect(await saveInCity("b", dinner, "Honolulu")).toEqual({
      ok: false,
      message:
        "This booking has changed. I have loaded the latest version; check it and press again.",
    });
    expect(trip).toMatchObject({
      revision: 6,
      dinner: { startTime: "22:30", note: "By the window" },
    });
    // The page has read it again.
    expect((await saveInCity("b", trip.dinner, "Honolulu")).ok).toBe(true);
    expect(trip.dinner).toMatchObject({
      startTime: "22:30",
      note: "By the window. In Honolulu",
    });
  });
});

describe("the row the focus follows", () => {
  it("is never a stay's check-out, which is there before and after", () => {
    const stay = { ...dinner, kind: "STAY" as const, endDate: "2027-03-03" };
    expect(isMovingRow(stay, "2027-03-03")).toBe(false);
    expect(isMovingRow(stay, "2027-03-02")).toBe(true);
    // Under "Still to fit in".
    expect(isMovingRow(stay, null)).toBe(true);
  });
});
