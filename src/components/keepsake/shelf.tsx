"use client";

import { useState, type KeyboardEvent } from "react";

import {
  EVERY_SAVED_PLACE,
  kindLabel,
  savedView,
  settledChoice,
  toggledFilter,
  type SavedChoice,
  type SavedFilter,
  type SavedTab,
} from "@/features/places/contracts";

import {
  limitWords,
  type LimitMark,
} from "@/features/recommendations/contracts";

import { MoveMenu } from "./move-menu";
import { PlaceArt } from "./place-art";
import { chip, eyebrow, field, quiet } from "./styles";
import { placeKind, type CardPlace } from "./types";

/** A saved place, with how it stands against the traveller's rules (TB-MEM-05). */
export type ShelfPlace = CardPlace & LimitMark;

type ShelfProps = {
  /** Oldest saved first, as the plan keeps them. Shown latest first. */
  places: ShelfPlace[];
  showPhoto: boolean;
  openSlots: { value: string; label: string }[];
  onPlace: (placeId: string, slotId: string) => void;
  onLook: (placeId: string) => void;
};

const filterWords: Record<SavedFilter, string> = {
  saved: "Saved by you",
  "taken-out": "Taken out of the plan",
  added: "Added by you",
};
const tabWord = (tab: SavedTab) => (tab === "all" ? "All" : kindLabel(tab));

const PANEL = "shelf-panel";
/** Before a control goes away under the keyboard, its focus moves to the list. */
const focusList = () => document.getElementById(PANEL)?.focus();

/** The tab an arrow, Home or End key leads to, or null for any other key. */
export function tabAfterKey(
  key: string,
  tabs: SavedTab[],
  current: SavedTab,
): SavedTab | null {
  const at = tabs.indexOf(current);
  const to = {
    ArrowRight: (at + 1) % tabs.length,
    ArrowLeft: (at - 1 + tabs.length) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }[key];
  return to === undefined ? null : tabs[to];
}

/** The saved places, with what the traveller chose to see of them (TB-ITN-28). View only. */
export function Shelf(props: ShelfProps) {
  const [chosen, setChosen] = useState(EVERY_SAVED_PLACE);
  // A tab that emptied, or a search on a list now too short for one, is
  // dropped for good, so it doesn't come back with a later place.
  const choice = settledChoice(props.places, chosen);
  if (choice !== chosen) setChosen(choice);

  return <ShelfView {...props} choice={choice} onChoice={setChosen} />;
}

export function ShelfView({
  places,
  showPhoto,
  openSlots,
  onPlace,
  onLook,
  choice,
  onChoice,
}: ShelfProps & {
  choice: SavedChoice;
  onChoice: (choice: SavedChoice) => void;
}) {
  const view = savedView(places, choice);
  const hasTabs = view.tabs.length > 0;
  const none = view.shown.length === 0;

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    // Alt and an arrow is the browser's Back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const tab = tabAfterKey(event.key, view.tabs, choice.tab);
    if (!tab) return;
    event.preventDefault();
    onChoice({ ...choice, tab });
    document.getElementById(`shelf-tab-${tab}`)?.focus();
  };
  const toggle = (filter: SavedFilter) => {
    const next = { ...choice, filters: toggledFilter(choice.filters, filter) };
    if (!savedView(places, next).filters.includes(filter)) focusList();
    onChoice(next);
  };

  return (
    <section
      data-qa="shelf"
      aria-labelledby="shelf-heading"
      className="border-t border-ink/12 pt-7"
    >
      <h2 id="shelf-heading" className={eyebrow}>
        Saved for later
      </h2>
      {places.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted italic">
          Nothing saved yet. Use Save for later on any card.
        </p>
      ) : (
        <>
          {hasTabs && (
            <div
              role="tablist"
              aria-labelledby="shelf-heading"
              className="mt-3 flex flex-wrap gap-x-5 gap-y-1"
            >
              {view.tabs.map((tab) => {
                const selected = tab === choice.tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    id={`shelf-tab-${tab}`}
                    aria-selected={selected}
                    aria-controls={PANEL}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onChoice({ ...choice, tab })}
                    onKeyDown={onTabKey}
                    className={`min-h-9 min-w-6 font-sans text-[15px] font-medium transition-colors duration-150 ease-settle pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${
                      selected
                        ? "border-b-2 border-ink text-ink"
                        : "mb-0.5 text-muted hover:underline hover:underline-offset-4"
                    }`}
                  >
                    {tabWord(tab)}
                  </button>
                );
              })}
            </div>
          )}
          <div
            id={PANEL}
            role={hasTabs ? "tabpanel" : "group"}
            aria-labelledby={
              hasTabs ? `shelf-tab-${choice.tab}` : "shelf-heading"
            }
            tabIndex={-1}
          >
            {view.hasTools && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Search your saved places by name"
                  placeholder="Search by name"
                  autoComplete="off"
                  value={choice.query}
                  onChange={(event) =>
                    onChoice({ ...choice, query: event.target.value })
                  }
                  className={`${field} w-full sm:w-56`}
                />
                {view.filters.length > 0 && (
                  <div
                    role="group"
                    aria-label="Filter your saved places"
                    className="flex flex-wrap gap-2"
                  >
                    {view.filters.map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        aria-pressed={choice.filters.includes(filter)}
                        onClick={() => toggle(filter)}
                        className={chip}
                      >
                        {filterWords[filter]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* The count is for a screen reader: the eye has the list. */}
            {(hasTabs || view.hasTools) && (
              <p
                role="status"
                className={none ? "mt-4 text-[15px]" : "sr-only"}
              >
                {!none
                  ? `${view.shown.length} ${view.shown.length === 1 ? "place" : "places"}`
                  : choice.tab === "all"
                    ? "No saved place matches."
                    : `No match under ${tabWord(choice.tab)}.`}
              </p>
            )}
            {none ? (
              <div className="mt-1 flex flex-wrap gap-x-5">
                {view.matchesInAll > 0 && (
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => {
                      focusList();
                      onChoice({ ...choice, tab: "all" });
                    }}
                  >
                    {`Show ${view.matchesInAll} under All`}
                  </button>
                )}
                <button
                  type="button"
                  className={quiet}
                  onClick={() => {
                    focusList();
                    onChoice({ ...choice, query: "", filters: [] });
                  }}
                >
                  Clear search and filters
                </button>
              </div>
            ) : (
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {view.shown.map((place) => (
                  <li
                    key={place.id}
                    className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-4 rounded-[4px] bg-card p-2 shadow-[0_0_0_1px_rgb(29_26_22/0.12),0_4px_12px_rgb(29_26_22/0.05)]"
                  >
                    <PlaceArt
                      place={place}
                      showPhoto={showPhoto}
                      kindBeside
                      sizes="115px"
                      className="aspect-square"
                    />
                    <div className="min-w-0 space-y-1.5 py-1 pr-2">
                      <button
                        type="button"
                        onClick={() => onLook(place.id)}
                        className="block text-left font-serif text-[19px] leading-tight underline pointer-coarse:min-h-11 decoration-ink/25 underline-offset-4 [overflow-wrap:anywhere]"
                      >
                        {place.name}
                      </button>
                      {/* A thumbnail's stamp has no room for the word. */}
                      <p className="font-sans text-[13px] text-muted">
                        {placeKind(place)}
                      </p>
                      {limitWords(place) && (
                        <p className="font-sans text-[13px] text-muted [overflow-wrap:anywhere]">
                          {limitWords(place)}
                        </p>
                      )}
                      <MoveMenu
                        label={`Place ${place.name} in…`}
                        placeholder="Place in…"
                        action="Place"
                        actionLabel={`Place ${place.name} in the chosen slot`}
                        options={openSlots}
                        onChoose={(slotId) => onPlace(place.id, slotId)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
