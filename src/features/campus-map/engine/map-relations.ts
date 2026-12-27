import type { MapFeature, MapState } from "./atlas-types";
import { t } from "./language";
import { joinNames, placeName, quickRow, section } from "./panel-ui";
import type {
  MapEvent,
  MapOrganization,
  MapStory,
  RecordStore,
} from "./records";
import { clean, shortName } from "./ui";

type EventEntry = [string, MapEvent];
type OrganizationEntry = [string, MapOrganization];

export interface RelationSearchResult {
  org: OrganizationEntry[];
  events: EventEntry[];
  pins: { fid: string; label: string; full: string }[];
}

export function mapRelations(
  st: MapState,
  records: RecordStore,
  facets: ReadonlyMap<string, MapFeature>,
) {
  const allEvents = () =>
    Object.entries(records.activities)
      .filter(([, e]) => (e.knownFrom || e.date) <= st.date)
      .sort(([, a], [, b]) => {
        const upcomingA = a.date >= st.date,
          upcomingB = b.date >= st.date;
        if (upcomingA !== upcomingB) return upcomingA ? -1 : 1;
        const aa = a.date + (a.hours || ""),
          bb = b.date + (b.hours || "");
        return upcomingA ? aa.localeCompare(bb) : bb.localeCompare(aa);
      });
  function activityOrganizations(events: EventEntry[]) {
    const rows = new Map<string, Set<string>>();
    for (const [, e] of events)
      for (const [col, title] of [
        ["hosts", t("主办", "Host")],
        ["runners", t("承办", "Co-host")],
        ["units", t("组织方", "Organizer")],
      ] as const) {
        for (const id of e[col] ?? []) {
          const roles = rows.get(id) ?? new Set<string>();
          roles.add(title);
          rows.set(id, roles);
        }
      }
    return [...rows]
      .map(([id, roles]) =>
        quickRow(
          "org",
          id,
          "University",
          records.orgs[id].name,
          joinNames([...roles]),
        ),
      )
      .join("");
  }
  const orgSpaces = (f: MapFeature | undefined) =>
    f
      ? Object.entries(records.orgs).flatMap(([id, o]) =>
          (o.spaces || [])
            .filter(([fid]) => fid === f.id)
            .map(([, room, level]) => ({ id, o, room, level })),
        )
      : [];
  const eventLabel = (e: MapEvent) =>
    e.online ? t("线上活动", "Online event") : e.label || e.room || "";
  const eventRow = ([id, e]: EventEntry) =>
    quickRow(
      "event",
      id,
      "CalendarDays",
      e.title,
      [
        e.date > st.date ? t("即将举行", "Upcoming") : null,
        e.date,

        eventLabel(e),
      ]
        .filter(Boolean)
        .join(" · "),
    );
  const articleRow = (a: MapStory) =>
    quickRow(
      "story-all",
      a.id,
      "NotebookText",
      a.title,
      `${a.published} · ${a.source}`,
    );
  function placedSpaces(f: MapFeature) {
    return orgSpaces(f)
      .map(({ id, o, room }) =>
        quickRow(
          "space",
          JSON.stringify([f.id, id, room]),
          o.glyph || "University",
          `${o.name} · ${room}`,
          "",
          t("活动室", "Activity room"),
        ),
      )
      .join("");
  }
  function relationSearch(q: string): RelationSearchResult {
    const term = clean(q);
    const match = (terms: string[]) =>
      terms.some((v) => clean(v).includes(term));
    const org = Object.entries(records.orgs).filter(([, o]) =>
      match([o.name, ...o.also]),
    );
    const events = allEvents().filter(([, e]) => match([e.title]));
    const indexed = org.find(
      ([, o]) => o.spaces && match([o.name, ...o.also]) && term.length >= 3,
    );
    const spaces = indexed?.[1].spaces || [];
    const pins = spaces.flatMap(([fid, room]) => {
      const feature = facets.get(fid);
      if (!feature) return [];
      return [
        {
          fid,
          label: `${shortName[feature.campus]} · ${room}`,
          full: `${placeName(feature)} ${room}`,
        },
      ];
    });
    return { org, events, pins };
  }
  function relationResults(r: RelationSearchResult, last = false) {
    if (last)
      return r.events.length
        ? section(
            t("相关活动", "Related events"),
            r.events.map(eventRow).join(""),
          )
        : "";
    return r.org.length
      ? section(
          t("机构", "Organizations"),
          r.org
            .map(([id, o]) =>
              quickRow(
                "org",
                id,
                o.glyph || "University",
                o.name,
                o.roomSummary ||
                  t("查看相关活动和报道", "See related events and news"),
              ),
            )
            .join(""),
        )
      : "";
  }
  function openRelation(type: string, id: string, initial = false) {
    const path =
      type === "event" && Object.hasOwn(records.activities, id)
        ? `/catalog/young-events/${encodeURIComponent(id)}`
        : type === "org" && Object.hasOwn(records.orgs, id)
          ? records.orgs[id].page
          : null;
    if (!path) return false;
    if (initial) location.replace(path);
    else location.assign(path);
    return true;
  }
  function eventsAt(f: MapFeature) {
    return allEvents().filter(
      ([, e]) =>
        e.ids.includes(f.id) && (!st.room || e.rooms.includes(st.room)),
    );
  }

  return {
    activityOrganizations,
    articleRow,
    eventRow,
    eventsAt,
    openRelation,
    orgSpaces,
    placedSpaces,
    relationResults,
    relationSearch,
  };
}
