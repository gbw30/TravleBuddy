import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { NO_TICKET, readTicket, StartTrip, ticketsToStart } from "./start-trip";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("starting a trip", () => {
  const html = renderToStaticMarkup(<StartTrip />);

  it("has one headline, the choice, the ticket question and one start button", () => {
    expect(html.match(/<h[1-6]/g)).toHaveLength(1);
    expect(html).not.toContain('aria-label="Progress"');
    const order = [
      "How would you like to",
      'role="radiogroup"',
      'aria-label="Your tickets"',
      ">Start planning together<",
    ].map((part) => html.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
  });

  it("says no time a way takes: nobody has measured one", () => {
    expect(html).toContain("you choose every stop");
    expect(html).toContain("change anything after");
    const words = html.replace(/<[^>]*>/g, " ");
    expect(words).not.toMatch(/minute|\bmin\b|about \d/i);
  });

  it("marks the chosen way for screen readers, with no arrow", () => {
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html).not.toContain("→");
  });
});

describe("a ticket still in the form when the trip starts (TB-STA-02)", () => {
  const typed = {
    ...NO_TICKET,
    mode: "TRAIN" as const,
    from: "London (LHR)",
    to: "Tokyo",
    departDate: "2027-05-10",
    departTime: "11:00",
    arriveDate: "2027-05-11",
    arriveTime: "07:30",
  };
  const read = readTicket(typed);
  const ticket = "ticket" in read ? read.ticket : null;

  it("goes along after the ones added, with its reference left out", () => {
    expect(ticket).toMatchObject({ mode: "TRAIN", to: "Tokyo" });
    const added = { ...ticket!, to: "Osaka" };
    expect(ticketsToStart([added], typed)).toEqual({
      tickets: [added, ticket],
    });
  });

  it("stops the start at the first field that is missing", () => {
    for (const field of [
      "from",
      "to",
      "departDate",
      "departTime",
      "arriveDate",
      "arriveTime",
    ] as const) {
      expect(ticketsToStart([], { ...typed, [field]: " " })).toMatchObject({
        problem: { field },
      });
    }
    expect(
      ticketsToStart([], { ...NO_TICKET, reference: "BA 5" }),
    ).toMatchObject({ problem: { field: "from" } });
  });

  it("stops at the arrival when it is before the departure", () => {
    expect(
      ticketsToStart([], { ...typed, arriveDate: "2027-05-01" }),
    ).toMatchObject({
      problem: {
        field: "arriveDate",
        message: expect.stringContaining("before the departure"),
      },
    });
  });

  it("changes nothing when the form is untouched, whatever its kind", () => {
    expect(ticketsToStart([ticket!], NO_TICKET)).toEqual({
      tickets: [ticket],
    });
    expect(ticketsToStart([], { ...NO_TICKET, mode: "BUS" })).toEqual({
      tickets: [],
    });
  });
});
