import type { EventType } from "@palimpsest/core";

/** What a page's event list can be cut down to. */
export type EventFilter = "all" | "wars" | "rulers" | "faith" | "plague" | "places";

/** The filters in their order, with their labels. */
export const EVENT_FILTERS: readonly { filter: EventFilter; label: string }[] = [
  { filter: "all", label: "All" },
  { filter: "wars", label: "Wars" },
  { filter: "rulers", label: "Rulers" },
  { filter: "faith", label: "Faith" },
  { filter: "plague", label: "Plague" },
  { filter: "places", label: "Places" },
];

/**
 * The one filter each kind of event belongs to: wars and their treaties; rulers and realms (who
 * holds what, how it is governed); faith; plague and famine; places (settlements, peoples,
 * routes, landmarks, innovations, books, culture).
 */
export const EVENT_FILTER_OF: Record<EventType, Exclude<EventFilter, "all">> = {
  "war-declared": "wars",
  battle: "wars",
  peace: "wars",
  "province-conquered": "wars",
  revolt: "wars",
  "alliance-formed": "wars",
  "alliance-ended": "wars",
  "vassal-sworn": "wars",
  "vassal-freed": "wars",
  "treaty-signed": "wars",
  "treaty-ended": "wars",
  "realm-founded": "rulers",
  "realm-fell": "rulers",
  "province-joined": "rulers",
  "government-changed": "rulers",
  "capital-moved": "rulers",
  succession: "rulers",
  regency: "rulers",
  usurpation: "rulers",
  "dynasty-founded": "rulers",
  "cadet-branch-founded": "rulers",
  "dynasty-extinct": "rulers",
  "law-changed": "rulers",
  "royal-marriage": "rulers",
  "realm-inherited": "rulers",
  "realm-partitioned": "rulers",
  "province-transferred": "rulers",
  "religion-founded": "faith",
  "religion-schism": "faith",
  "realm-converted": "faith",
  "province-converted": "faith",
  "epidemic-began": "plague",
  "epidemic-reached": "plague",
  "epidemic-ended": "plague",
  famine: "plague",
  drought: "plague",
  "great-winter": "plague",
  "people-founded": "places",
  "province-settled": "places",
  "settlement-founded": "places",
  "settlement-grew": "places",
  "settlement-declined": "places",
  "settlement-abandoned": "places",
  "people-split": "places",
  "route-opened": "places",
  "route-closed": "places",
  "culture-shifted": "places",
  "province-assimilated": "places",
  "settlement-renamed": "places",
  "innovation-appeared": "places",
  "innovation-adopted": "places",
  "landmark-begun": "places",
  "landmark-built": "places",
  "landmark-damaged": "places",
  "landmark-rebuilt": "places",
  "landmark-ruined": "places",
  siege: "wars",
  "settlement-sacked": "wars",
  raid: "wars",
  "soldiers-hired": "wars",
  feud: "wars",
  "colony-founded": "places",
  "colony-freed": "rulers",
  "league-formed": "rulers",
  "league-joined": "rulers",
  "league-parted": "rulers",
  "head-chosen": "rulers",
  "temple-founded": "rulers",
  "book-written": "places",
  "library-burned": "places",
  fire: "places",
  flood: "places",
  earthquake: "places",
  eruption: "places",
  "quarter-founded": "places",
  "market-granted": "places",
  "walls-raised": "places",
};

/** Whether an event of `type` shows under `filter`. */
export function keeps(filter: EventFilter, type: EventType): boolean {
  return filter === "all" || EVENT_FILTER_OF[type] === filter;
}
