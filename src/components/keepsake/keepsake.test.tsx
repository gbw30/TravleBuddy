import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { alsoInSentence, CloserLook } from "./closer-look";
import { DayStamp } from "./day-stamp";
import { ItineraryRow } from "./itinerary-row";
import { PlaceArt } from "./place-art";
import { PostageStamp } from "./postage-stamp";
import { Postcard, priceLabel, ratingLabel } from "./postcard";
import { TicketStub } from "./ticket-stub";
import type { CardPlace } from "./types";

const place: CardPlace = {
  id: "sometaro",
  name: "Sometaro",
  essentials: "Okonomiyaki · 9 min walk",
  summary: "Cook-it-yourself okonomiyaki in an old wooden house.",
  reason: "You like slow lunches, and it is nine minutes from Senso-ji.",
  address: "2-2-2 Nishiasakusa, Taito",
  hours: null,
  priceLevel: null,
  rating: null,
  photo: null,
  photoCredit: null,
  links: null,
  hoursDoubt: null,
};

describe("keepsake components", () => {
  it("draws a shrine's gate on the word Shrine alone, not on a church", () => {
    const drawn = (word: string) =>
      renderToStaticMarkup(<PostageStamp word={word} small />).match(
        / d="([^"]+)"/,
      )![1];
    expect(drawn("Temple")).toBe(drawn("Shrine or temple"));
    expect(drawn("Shrine")).not.toBe(drawn("Temple"));
  });

  it("postcard front shows the place and is not flipped", () => {
    const html = renderToStaticMarkup(
      <Postcard place={place} showPhoto onPick={() => {}} />,
    );
    expect(html).toContain("Sometaro");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain(
      'aria-label="Sometaro. Turn over for why. Flip card"',
    );
    expect(html).toContain(">Pick<");
    expect(html).not.toContain(">Save for later<");
    // The card is as tall as its front: the back is out of the flow until turned.
    expect(html).toMatch(
      /data-qa="postcard-turned" class="[^"]*absolute inset-0 overflow-hidden/,
    );
  });

  it("names each action after the place and announces the back", () => {
    const html = renderToStaticMarkup(
      <Postcard
        place={place}
        showPhoto
        onPick={() => {}}
        onSave={() => {}}
        onCloserLook={() => {}}
      />,
    );
    expect(html).toContain('aria-label="Pick Sometaro"');
    expect(html).toContain('aria-label="Save Sometaro for later"');
    expect(html).toContain('aria-label="Closer look at Sometaro"');
    expect(html).toContain('aria-live="polite"');
  });

  describe("the closer look", () => {
    const look = (over: Partial<CardPlace>) =>
      renderToStaticMarkup(
        <CloserLook
          place={{ ...place, ...over }}
          variant="overlay"
          showPhoto
          onClose={() => {}}
        />,
      );
    const links = {
      website: "https://sometaro.example",
      maps: "https://www.google.com/maps/search/?api=1&query=Sometaro",
      osm: "https://www.openstreetmap.org/node/1",
    };

    it("links a photo and its licence", () => {
      const html = look({
        photo: "/prototype/photos/senso-ji.jpg",
        photoCredit: "senso-ji",
      });
      expect(html).toMatch(
        /Photo: <a href="https:\/\/commons\.wikimedia\.org[^>]*>Guilhem Vellut<\/a>, <a href="https:\/\/creativecommons\.org[^>]*>CC BY 2\.0<\/a>/,
      );
    });

    it("says where the place sits in the day, or what picking it would mean (TB-CRD-04)", () => {
      const text = "Day 2, 10:55. Morning until 11:40.";
      const planned = look({ inDay: { picked: true, text } });
      expect(planned).toContain("In your day");
      expect(planned).toContain(text);
      const offered = look({ inDay: { picked: false, text } });
      expect(offered).toContain("If you pick it");
      expect(offered).not.toContain("In your day");
      // A place in no slot: nothing is said.
      expect(look({})).not.toMatch(/In your day|If you pick it/);
    });

    it("offers removal only for a place the traveller added, and asks first", () => {
      const render = (over: Partial<CardPlace>, onRemove?: () => void) =>
        renderToStaticMarkup(
          <CloserLook
            place={{ ...place, ...over }}
            variant="enlarged"
            showPhoto
            onClose={() => {}}
            onRemove={onRemove}
          />,
        );
      const remove = () => {};
      expect(render({ own: true }, remove)).toContain("Remove this place");
      // Nothing is removed by that button alone: the confirm step is not shown yet.
      expect(render({ own: true }, remove)).not.toContain("Keep it");
      expect(render({ own: false }, remove)).not.toContain("Remove this place");
      expect(render({ own: true })).not.toContain("Remove this place");
    });

    it("names the other trips that hold the place, and says nothing when there are none", () => {
      expect(alsoInSentence([])).toBe("");
      expect(alsoInSentence(null)).toBe(
        "I could not check your other trips. Removing it also opens any slot it holds there.",
      );
      expect(alsoInSentence(["Lisbon and Porto"])).toBe(
        'It is also in your trip "Lisbon and Porto". Removing it opens that slot too.',
      );
      expect(alsoInSentence(["A", "B", "C"])).toBe(
        'It is also in your trips "A", "B" and "C". Removing it opens those slots too.',
      );
    });

    it("puts the doubt under the hours in the label style", () => {
      const html = look({
        hours: "Mo-Su 09:00-18:00",
        hoursDoubt: "Last updated on the map in 2021. Worth a check.",
      });
      expect(html).toContain(
        '<dd>Mo-Su 09:00-18:00<p class="font-sans text-[13px] leading-6 text-muted">Last updated on the map in 2021. Worth a check.</p></dd>',
      );
      expect(look({})).not.toContain("Worth a check");
    });

    it("says the hours are not listed, and leaves the doubt to say the rest", () => {
      const html = look({
        hours: null,
        hoursDoubt: "Hours not known. Check before you go.",
      });
      expect(html).toContain(
        '<dd>Not listed<p class="font-sans text-[13px] leading-6 text-muted">Hours not known. Check before you go.</p></dd>',
      );
      expect(html).not.toContain("Hours unknown");
    });

    it("lists the three links, each opening in a new tab and named", () => {
      const html = look({ links });
      expect(html).toContain("Check it yourself");
      for (const [href, name] of [
        [links.website, "Sometaro website, opens in a new tab"],
        [links.maps, "Sometaro on Google Maps, opens in a new tab"],
        [links.osm, "Sometaro on OpenStreetMap, opens in a new tab"],
      ]) {
        const tag = html
          .match(/<a [^>]*>/g)
          ?.find((item) =>
            item.includes(`href="${href?.replace("&", "&amp;")}"`),
          );
        expect(tag).toContain('target="_blank"');
        expect(tag).toContain('rel="noopener noreferrer"');
        expect(tag).toContain(`aria-label="${name}"`);
      }
    });

    it("leaves out a link there is none for, and the row for a sample", () => {
      const html = look({ links: { ...links, website: null, osm: null } });
      expect(html).toContain("on Google Maps");
      expect(html).not.toContain("website");
      expect(html).not.toContain("OpenStreetMap");
      expect(look({ links: null })).not.toContain("Check it yourself");
    });
  });

  it("uses the postcard back when there is no photo", () => {
    const html = renderToStaticMarkup(<PlaceArt place={place} showPhoto />);
    expect(html).toContain('data-qa="postcard-back"');
    expect(html).toContain("No photo yet");
    expect(html).not.toContain("<img");
  });

  it("uses the photo only when photos are on", () => {
    const withPhoto = { ...place, photo: "/prototype/photos/sometaro.jpg" };
    expect(
      renderToStaticMarkup(<PlaceArt place={withPhoto} showPhoto />),
    ).toContain('alt="Sometaro"');
    expect(
      renderToStaticMarkup(<PlaceArt place={withPhoto} showPhoto={false} />),
    ).not.toContain("<img");
  });

  it("keeps what a listing does not confirm apart from the next fact", () => {
    const essentials =
      "Market · about 9 min on foot · or 5 min by bus · not confirmed: vegan, nut allergy";
    const html = renderToStaticMarkup(
      <Postcard place={{ ...place, essentials }} showPhoto={false} />,
    );
    expect(html).toContain(
      "About 9 min on foot, or 5 min by bus. Not confirmed: vegan, nut allergy. Price unknown",
    );
  });

  it("says the kind of place to a screen reader, and the rest without dots", () => {
    const html = renderToStaticMarkup(<Postcard place={place} showPhoto />);
    expect(html).toMatch(
      /<span id="[^"]+"[^>]*><span class="sr-only">Okonomiyaki, <\/span>9 min walk\. Price unknown<\/span>/,
    );
  });

  it("states unknown price and rating", () => {
    expect(priceLabel(null)).toBe("Price unknown");
    expect(priceLabel(2)).toBe("¥¥");
    expect(ratingLabel(null)).toBe("No rating yet");
    expect(ratingLabel(4.5)).toBe("4.5 rating");
  });

  it("ticket stub is marked booked", () => {
    expect(
      renderToStaticMarkup(<TicketStub time="09:00" title="Hotel check-out" />),
    ).toContain(">Booked<");
  });

  it("day stamp has visible and spoken text", () => {
    const html = renderToStaticMarkup(<DayStamp city="Tokyo" day={2} />);
    expect(html).toContain("TOKYO, DAY 2");
    expect(html).toContain('aria-label="Tokyo, day 2"');
  });

  it("open active row says it is being chosen, and flags are text", () => {
    expect(
      renderToStaticMarkup(
        <ItineraryRow time="12:30" title="Lunch" variant="open" active />,
      ),
    ).toContain("choosing now");
    expect(
      renderToStaticMarkup(
        <ItineraryRow
          time="20:00"
          title="Senso-ji"
          variant="item"
          flag="Closed at this time"
        />,
      ),
    ).toContain("Closed at this time");
  });
});
