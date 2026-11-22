import { describe, expect, it } from "vitest";

import { hoursDoubt } from "./opening-hours";

const today = "2027-05-11";
const osm = (over: Partial<Parameters<typeof hoursDoubt>[0]> = {}) => ({
  origin: "OSM" as const,
  openingHours: "Mo-Su 09:00-18:00",
  tags: {},
  lastEditedAt: null,
  ...over,
});

describe("hoursDoubt", () => {
  it("is null when the hours were checked within a year", () => {
    expect(
      hoursDoubt(
        osm({
          tags: { "check_date:opening_hours": "2027-01-10" },
          // The hours' own date wins over an old edit.
          lastEditedAt: "2019-01-01T00:00:00.000Z",
        }),
        today,
      ),
    ).toBeNull();
  });

  it("names the year of an old check_date", () => {
    expect(hoursDoubt(osm({ tags: { check_date: "2021-03-01" } }), today)).toBe(
      "Last updated on the map in 2021. Worth a check.",
    );
  });

  it("reads a year and month as the first of that month, so a stale check is not hidden by a newer edit", () => {
    for (const tags of [
      { check_date: "2021-03" },
      { "check_date:opening_hours": "2021-03" },
    ] as Record<string, string>[]) {
      expect(
        hoursDoubt(
          osm({ tags, lastEditedAt: "2027-04-01T10:00:00.000Z" }),
          today,
        ),
      ).toBe("Last updated on the map in 2021. Worth a check.");
    }
    expect(hoursDoubt(osm({ tags: { check_date: "2027-01" } }), today)).toBe(
      null,
    );
  });

  it("reads the date at the start of a value that goes on, and nothing that only looks like one", () => {
    for (const check_date of ["2021-03-15;2023-01-02", "2021-03-15 10:00"]) {
      expect(hoursDoubt(osm({ tags: { check_date } }), today)).toBe(
        "Last updated on the map in 2021. Worth a check.",
      );
    }
    // Seven digits are not a year and month: the edit time is used instead.
    expect(
      hoursDoubt(
        osm({
          tags: { check_date: "2021-031" },
          lastEditedAt: "2027-04-01T10:00:00.000Z",
        }),
        today,
      ),
    ).toBeNull();
  });

  it("doubts hours checked more than 12 months ago, and not those checked exactly 12 months ago", () => {
    const line = "Last updated on the map in 2026. Worth a check.";
    const checked = (check_date: string) =>
      hoursDoubt(osm({ tags: { check_date } }), today);
    expect(checked("2026-05-11")).toBeNull();
    expect(checked("2026-05-10")).toBe(line);
  });

  it("counts 12 months back from 29 February as 28 February", () => {
    const checked = (check_date: string) =>
      hoursDoubt(osm({ tags: { check_date } }), "2028-02-29");
    expect(checked("2027-02-28")).toBeNull();
    expect(checked("2027-02-27")).toBe(
      "Last updated on the map in 2027. Worth a check.",
    );
  });

  it("falls back to the edit time, and names its year when two years old", () => {
    expect(
      hoursDoubt(osm({ lastEditedAt: "2025-02-03T10:00:00.000Z" }), today),
    ).toBe("Last updated on the map in 2025. Worth a check.");
    expect(
      hoursDoubt(osm({ lastEditedAt: "2026-09-03T10:00:00.000Z" }), today),
    ).toBeNull();
  });

  it("says no one knows when there is no date at all", () => {
    expect(hoursDoubt(osm(), today)).toBe(
      "Not known when these hours were last checked. Worth a check.",
    );
  });

  it("says the hours are not known when absent, and not read when listed but unreadable", () => {
    expect(hoursDoubt(osm({ openingHours: null }), today)).toBe(
      "Hours not known. Check before you go.",
    );
    // The listed text is shown above this line: it is known, just not read.
    expect(hoursDoubt(osm({ openingHours: "sunrise-sunset" }), today)).toBe(
      "I could not read these hours. Check before you go.",
    );
  });

  it("leaves a sample or own place with hours alone", () => {
    expect(hoursDoubt(osm({ origin: "SAMPLE" }), today)).toBeNull();
    expect(hoursDoubt(osm({ origin: "USER" }), today)).toBeNull();
  });
});
