import type {
  MapData,
  MapFeature,
  MapSearchPin,
  MapState,
  RoomEntry,
} from "./atlas-types";
import type { RelationSearchResult } from "./detail-panels";
import { t } from "./language";
import type { Viewer } from "./map";
import { findMenus } from "./meal-view";
import { displayName } from "./names";
import { placeName } from "./panel-ui";
import { createPlaceSearch, mapRoomChoice } from "./place-search";
import type { MapStory } from "./records";
import { roomAddress } from "./room-code";
import {
  type BoardingReference,
  boardingReferences,
  busStopName,
  datedLabel,
  stops,
} from "./rules";
import schedule from "./services";
import type { StoryFeed } from "./stories";
import {
  campusFull,
  campusNames,
  clean,
  labelOf,
  placeTitle,
  shortName,
} from "./ui";
import policy from "./venue-data";

export const aedQuery =
  /^(?:附近\s*|nearby\s+)?(?:AED|除颤器|急救设备|defibrillators?|emergency equipment)$/i;

export type DatedBoarding = {
  scope: string;
  groups: BoardingGroup[];
  selected: BoardingGroup[];
  refs: BoardingReference[];
  pins: MapSearchPin[];
};

type BoardingGroup = { k: string; refs: BoardingReference[] };

export type SearchResults = {
  tagged?: string[];
  term?: string;
  rel: RelationSearchResult;
  exact?: RoomEntry;
  matches: RoomEntry[];
  places: MapFeature[];
  stations: string[];
  stories: MapStory[];
  menus: ReturnType<typeof findMenus>;
  ambiguous?: boolean;
  pins: MapSearchPin[];
  board?: DatedBoarding | null;
  siteName?: string;
};

type SearchOptions = {
  bus: MapData["transit"];
  st: MapState;
  all: readonly MapFeature[];
  entries: readonly RoomEntry[];
  byRoom: ReadonlyMap<string, RoomEntry>;
  facets: ReadonlyMap<string, MapFeature>;
  view: Pick<Viewer, "world" | "v">;
  feed: StoryFeed;
  relationSearch: (query: string) => RelationSearchResult;
};

export function createBrowseSearch({
  bus: B,
  st,
  all,
  entries,
  byRoom,
  facets,
  view,
  feed,
  relationSearch,
}: SearchOptions) {
  const matchPlaces = createPlaceSearch(all);
  let orderedRooms: RoomEntry[] | undefined;
  function roomDirectory() {
    if (orderedRooms) return orderedRooms;
    const collator = new Intl.Collator("zh-CN", { numeric: true });
    orderedRooms = entries
      .slice()
      .sort((a, b) => collator.compare(a.code, b.code));
    return orderedRooms;
  }
  const stopName = (id: string | number) =>
    busStopName(datedLabel(B, st.date, id));
  // A bus stop is a dated service reference. It may be a building or
  // just a description, and can change with the trip's source timetable.
  function datedStops(term: string): DatedBoarding | null {
    const parts = term.match(
      /^(.*?)(?:校车站点?|班车站点?|校车乘车点|班车乘车点|乘车点|校车|班车|shuttle(?:bus)?(?:stops?)?|boardingstops?)$/i,
    );
    if (!parts) return null;
    const sites = Object.keys(schedule.areas);
    const scope = parts[1]
      ? sites.find((k) =>
          campusNames(k).some((name) => clean(name) === parts[1]),
        )
      : "all";
    if (!scope) return null;
    const groups = sites
      .map((k) => ({ k, refs: boardingReferences(B, st.date, k) }))
      .filter((g) => g.refs.length);
    const selected = groups.filter((g) => scope === "all" || g.k === scope);
    const refs = selected.flatMap((g) => g.refs);
    const pins = refs.flatMap((r) => {
      const feature = r.fid ? facets.get(r.fid) : undefined;
      return feature
        ? [{ fid: feature.id, label: placeName(feature), board: true }]
        : [];
    });
    return { groups, scope, selected, refs, pins };
  }
  let aedOrigin: [number, number] | undefined;
  function nearbyAED(places: readonly MapFeature[]) {
    const [x, y] = aedOrigin ?? view.world.index[st.campus].mid;
    return places
      .flatMap((f) => {
        const point = Object.hasOwn(policy.aed, f.id)
          ? view.world.byId.get(f.id)?.p
          : undefined;
        return point
          ? [{ f, meters: Math.hypot(point[0] - x, point[1] - y) }]
          : [];
      })
      .sort((a, b) => a.meters - b.meters);
  }
  function searchResults(q: string): SearchResults {
    if (aedQuery.test(q)) {
      const nearest = nearbyAED(all);
      return {
        places: nearest.map((a) => a.f),
        pins: nearest.map(({ f }) => ({
          fid: f.id,
          label: [labelOf(f), displayName(policy.aed[f.id])]
            .filter(Boolean)
            .join(" · "),
          full: [placeTitle(f), displayName(policy.aed[f.id]), "AED"]
            .filter(Boolean)
            .join(" "),
          aed: true,
        })),
        matches: [],
        stations: [],
        stories: [],
        menus: [],
        rel: { pins: [], org: [], events: [] },
      };
    }
    q = roomAddress(q);
    const term = clean(q),
      rel = relationSearch(q);
    const { key, options, ambiguous, prefixes, site, siteName } = mapRoomChoice(
      q,
      byRoom,
    );
    const exact = byRoom.get(key);
    const matches = term
      ? roomDirectory().filter(
          (r) =>
            r.key.startsWith(key) ||
            options.includes(r.key) ||
            prefixes?.some((p) => r.key.startsWith(p)),
        )
      : [];
    const { places, exactPlaces } = matchPlaces(
      term,
      site,
      matches.length > 0,
      st.layers.candidates,
    );
    const stations = Object.keys(stops).filter((id) =>
      [
        stops[id],
        stopName(id),
        busStopName(stops[id]),
        busStopName(stopName(id)),
      ].some((name) =>
        [name, name + "校车站", name + "班车站", name + " shuttle stop"].some(
          (label) => clean(label).includes(term),
        ),
      ),
    );
    const stories =
      places === exactPlaces
        ? [...new Set(places.flatMap((f) => feed.tagged(f)))].sort((a, b) =>
            b.published.localeCompare(a.published),
          )
        : term
          ? feed.matches(q)
          : [];
    const menus = findMenus(q);
    // One selectable map callout per campus. Never collapse differently
    // named venues in the same campus to the first text match.
    const board = datedStops(term);
    let pins: MapSearchPin[] = [];
    if (board) pins = board.pins;
    else if (ambiguous || site) {
      pins = matches.map((r) => ({
        fid: r.fid,
        room: r.code,
        label: shortName[r.campus] + " · " + r.code,
      }));
      const annex = site && places.find((f) => f.key === site);
      if (annex) pins.push({ fid: annex.id, label: placeName(annex) });
    } else if (
      places.length > 1 &&
      places.length <= 8 &&
      places.every((f) => f.campus === places[0].campus) &&
      (places === exactPlaces ||
        places.every((f) =>
          [f.name, labelOf(f), placeTitle(f)].some((name) =>
            clean(name).includes(term),
          ),
        ))
    ) {
      pins = places.map((f) => ({ fid: f.id, label: labelOf(f) }));
    } else if (
      places.length >= 2 &&
      places.length <= 8 &&
      new Set(places.map((f) => f.campus)).size === places.length &&
      places.every((f) => !f.archived)
    ) {
      pins = places.map((f) => ({
        fid: f.id,
        label: f.external
          ? t("校外 · ", "Off campus · ") + placeName(f)
          : placeName(f).includes(shortName[f.campus])
            ? placeName(f)
            : shortName[f.campus] + " · " + placeName(f),
      }));
    } else if (term.length >= 2) {
      const direct = places.filter(
        (f) => !f.archived && !f.hidden && f.name.endsWith(term),
      );
      if (
        direct.length >= 2 &&
        new Set(direct.map((f) => f.campus)).size === direct.length
      ) {
        pins = direct.map((f) => ({
          fid: f.id,
          label: placeName(f).replace(
            campusFull[f.campus],
            shortName[f.campus],
          ),
        }));
      }
    }
    if (
      !pins.length &&
      !board &&
      !matches.length &&
      !places.length &&
      rel.pins.length
    )
      pins = rel.pins;
    return {
      tagged: places === exactPlaces ? places.map((f) => f.id) : [],
      term,
      rel,
      exact,
      matches,
      places,
      stations,
      stories,
      menus,
      ambiguous,
      pins,
      board,
      siteName,
    };
  }
  function rememberAEDOrigin() {
    if (!/^(附近|nearby\b)/i.test(st.query)) aedOrigin = [view.v.cx, view.v.cy];
  }
  return { searchResults, nearbyAED, rememberAEDOrigin, stopName };
}
