import { publicPublicationWhere } from "@/features/publications/server/publication-public-visibility";
import {
  youngOrganizationFilter,
  youngOrganizerHref,
} from "@/features/young/lib/young-organization-filter";
import { prisma } from "@/lib/db/prisma";
import { destination, eventDestinations } from "./locations";

import { pageSize, recordCandidates } from "./record-query";

function day(value: Date) {
  return new Date(value.getTime() + 28800000).toISOString().slice(0, 10);
}
export async function mapRecords(
  query: string,
  places: string[],
  offset: number,
) {
  const ids = await recordCandidates(query, places, offset);
  const [events, articles, organizations] = await Promise.all([
    prisma.youngEvent.findMany({
      where: { id: { in: ids.events }, startAt: { not: null } },
      orderBy: [
        { updatedAtUpstream: { sort: "desc", nulls: "last" } },
        { id: "desc" },
      ],

      select: {
        youngId: true,
        name: true,
        startAt: true,
        createdAtUpstream: true,
        location: true,
        places: true,
        organizationMembers: {
          select: {
            role: true,
            organizationSourceId: true,
            organization: { select: { name: true } },
          },
        },
      },
    }),
    prisma.publication.findMany({
      where: { ...publicPublicationWhere(), id: { in: ids.publications } },
      orderBy: [{ publishedDateShanghai: "desc" }, { id: "desc" }],

      select: {
        id: true,
        sourceId: true,
        source: { select: { name: true } },
        currentRevision: {
          select: {
            title: true,
            analysis: { select: { placeIds: true, roomCodes: true } },
            publishedAt: true,
            publicationType: true,
          },
        },
      },
    }),
    prisma.youngOrganization.findMany({
      where: { places: { some: {} } },
      select: {
        name: true,
        sourceId: true,
        places: { select: { placeKey: true, detail: true } },
      },
    }),
  ]);
  const orgs = new Map<
    string,
    { name: string; also: string[]; page: string; spaces?: string[][] }
  >();
  function register(id: string, name: string | null) {
    if (!name) return;
    if (!orgs.has(id))
      orgs.set(id, {
        name,
        also: [],
        page: youngOrganizerHref(youngOrganizationFilter(id)),
      });
    return orgs.get(id);
  }
  for (const row of organizations) {
    const org = register(row.sourceId, row.name);
    if (!org) continue;
    const spaces = row.places.flatMap((p) => {
      const target = destination(p.placeKey);
      return target ? [[target.id, p.detail]] : [];
    });
    if (spaces.length) org.spaces = spaces;
  }
  const activities = events.flatMap((e) => {
    const { label, links } = eventDestinations(e.location, e.places);
    if (!links.length || !e.startAt) return [];
    // Pending index matches are candidates only. An import can also change
    // the address between the candidate query and this read.
    if (!query && !links.some((link) => places.includes(link.id))) return [];
    const members = (role: string) =>
      e.organizationMembers.flatMap((m) =>
        m.role === role && register(m.organizationSourceId, m.organization.name)
          ? [m.organizationSourceId]
          : [],
      );
    return [
      [
        e.youngId,
        {
          title: e.name,
          date: day(e.startAt),
          knownFrom: e.createdAtUpstream ? day(e.createdAtUpstream) : "",
          label,
          ids: links.map((x) => x.id),
          rooms: links.map((x) => x.room).filter(Boolean),
          venue: links[0].id,
          room: links[0].room,
          hosts: members("sponsor"),
          runners: members("organizer"),
          units: members("organizing_unit"),
        },
      ] as const,
    ];
  });
  const reading = Object.fromEntries(
    articles.flatMap((a) => {
      const r = a.currentRevision;
      if (!r?.title || !r.publishedAt) return [];
      const index = r.analysis;
      return index?.placeIds.length
        ? [
            [
              a.id,
              {
                date: day(r.publishedAt),
                kind: r.publicationType === "news" ? "新闻" : "通知",
                title: r.title,
                sourceId: a.sourceId,
                source: a.source.name,
                ids: index.placeIds,
                rooms: index.roomCodes,
              },
            ] as const,
          ]
        : [];
    }),
  );
  return {
    next: ids.more ? offset + pageSize : null,
    reading,

    relations: {
      organizations: Object.fromEntries(orgs),
      events: Object.fromEntries(activities),
    },
  };
}
