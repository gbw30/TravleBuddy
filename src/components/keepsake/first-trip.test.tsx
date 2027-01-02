import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { sampleTrip } from "@/features/prototype/sample-trip";

import { FirstTrip } from "./first-trip";
import { addDays, dayLabel } from "./format";

const html = renderToStaticMarkup(
  <FirstTrip hasArchived={false} samplePlaces />,
);
const day = html.slice(html.indexOf("<section"), html.indexOf("</section>"));
/** What a screen reader gets: no markup, and nothing that is hidden from it. */
const spoken = (markup: string) =>
  markup
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(
      /<(span)[^>]*aria-hidden="true"[^>]*>(?:<(span|b)[^>]*>[^<]*(?:<b[^>]*>[^<]*<\/b>)?<\/\2>)*<\/\1>/g,
      "",
    )
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");

describe("Home before the first trip", () => {
  it("has one headline, with the page's only highlighted word", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(spoken(html)).toContain("Picture your Tuesday in Tokyo.");
    expect(html.match(/<em/g)).toHaveLength(1);
  });

  it("says it is a sample before it reads the day, in order and in words", () => {
    expect(day).toContain('aria-labelledby="sample-label sample-title"');
    expect(spoken(day).trim()).toBe(
      "Sample trip. Plan and times are examples. Three slow days in Tokyo " +
        "10–12 May 2027. Flight, hotel and one ticket are booked. " +
        "Five parts of the days are still open. " +
        "Day 2 Tuesday 11 May 2 open " +
        "10:00 Morning, still open Three places fit. See them below. " +
        "12:30 Lunch, still open " +
        "about 35 min by train " +
        "15:00 teamLab Planets Your ticket is for 15:00 Booked " +
        "about 25 min by train " +
        "19:00 Dinner at Itosho Temple cuisine, already chosen",
    );
  });

  it("has nothing in the day to press or to reach by keyboard", () => {
    expect(day).not.toMatch(
      /<(a|button|input|select|textarea|summary|details)\b|tabindex|role="button"|cursor-pointer/i,
    );
  });

  it("names the kind of each place and gives its reason from the sample trip", () => {
    const text = spoken(html);
    for (const id of sampleTrip.proposals["d2-morning"][0]) {
      expect(text).toContain(sampleTrip.places[id].reason);
    }
    expect(text).toContain("Senso-ji Temple Temple. 25 min by train");
    expect(text).toContain("Tokyo National Museum Museum. About 15 min ride");
    expect(text).toContain("Nezu Shrine Shrine. About 8 min ride");
  });

  it("describes the sample as it is", () => {
    // The welcome and the sheet say these in their own words.
    expect(
      sampleTrip.initial.filter((e) => e.type === "item" && e.locked),
    ).toHaveLength(3);
    expect(sampleTrip.places["hotel-graphy"].name).toContain("Nezu");
    expect(
      sampleTrip.commitments.find((c) => c.id === "c-teamlab"),
    ).toMatchObject({ date: "Tue 11 May", time: "15:00" });
    // Each day's own words and the date worked out from the first one agree.
    for (const { day, date } of sampleTrip.days) {
      expect(dayLabel(addDays(sampleTrip.startDate, day - 1))).toBe(
        `${date} 2027`,
      );
    }
    expect(spoken(html)).toContain("In this sample, the reasons are written");
  });

  it("leads to the sample trip", () => {
    expect(html).toMatch(
      /href="\/prototype\/trip"[^>]*>Look around this sample trip</,
    );
  });

  it("credits its photograph", () => {
    expect(html).toContain("tokyo-shinjuku-wide.jpg");
    expect(html).toMatch(/Photo: <a [^>]*>Morio<\/a>/);
  });
});
