import { activityHref } from "@/features/activities/lib/activity";
import { itemBoundary, periodText } from "@/features/agent/lib/timeline";
import { searchActivities } from "@/features/agent/server/event-search";
import { roomDestination } from "@/features/campus-map/room-destination";
import { roomMatchDescription } from "@/features/rooms/lib/room-map-types";
import { getRoomMapDirectory } from "@/features/rooms/server/room-map-directory";
import { youngDateRange } from "@/features/young/lib/young-event-display";
import {
  nextYoungEventChange,
  youngEventStatus,
} from "@/features/young/lib/young-event-status";
import { youngOrganizerHref } from "@/features/young/lib/young-organization-filter";
import { searchYoungOrganizerNames } from "@/features/young/server/young-organizer-service";
import {
  withYoungStatusFacts,
  youngStatusSelect,
} from "@/features/young/server/young-web-event-query";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { prisma } from "@/lib/db/prisma";
import type { GlobalSearchResultGroup } from "./global-search-types";

export async function searchActivityDirectory(
  search: string,
  locale: AppLocale,
  limit: number,
): Promise<GlobalSearchResultGroup> {
  const data = await searchActivities(prisma, { keyword: search, limit });
  const { campusUpdates, youngEvents: copy } = getMessages(locale);
  const now = Date.now();
  const youngIds = data.flatMap(({ youngId }) => (youngId ? [youngId] : []));
  const facts = youngIds.length
    ? await withYoungStatusFacts(
        prisma,
        await prisma.youngEvent.findMany({
          where: { youngId: { in: youngIds }, sourceMissing: false },
          select: youngStatusSelect,
        }),
      )
    : [];
  const statusByYoungId = new Map(facts.map((item) => [item.youngId, item]));
  return {
    type: "youngEvents",
    items: data.flatMap((event) => {
      const item = {
        id: event.youngId
          ? `youngEvent:${event.youngId}`
          : `activity:${event.activityId}`,
        title: event.name,
        href: activityHref(event.activityId),
      };
      if (event.youngId) {
        const official = statusByYoungId.get(event.youngId);
        if (!official) return [];
        recordPublicDataDeadline(nextYoungEventChange(official, now));
        const { label, signupLabel } = youngEventStatus(official, now, copy);
        const description = [
          youngDateRange(official.startAt, official.endAt, copy) ??
            copy.unknownTime,
          label,
          signupLabel !== label && signupLabel,
          event.location,
        ]
          .filter(Boolean)
          .join(" · ");
        return [{ ...item, description }];
      }
      const period = {
        startsAt: event.startAt ? new Date(event.startAt) : null,
        endsAt: event.endAt ? new Date(event.endAt) : null,
        startDay: event.startDay ?? false,
        endDay: event.endDay ?? false,
      };
      for (const boundary of [
        period.startsAt?.getTime(),
        itemBoundary(period),
      ]) {
        if (boundary && boundary > now) recordPublicDataDeadline(boundary);
      }
      const description = [
        periodText(period, campusUpdates),
        event.state && campusUpdates.state[event.state],
        event.location,
      ]
        .filter(Boolean)
        .join(" · ");
      return [{ ...item, description }];
    }),
  };
}

export async function searchYoungOrganizers(
  search: string,
  locale: AppLocale,
  limit: number,
): Promise<GlobalSearchResultGroup> {
  const data = await searchYoungOrganizerNames(search, limit);
  const copy = getMessages(locale).youngEvents;
  return {
    type: "youngOrganizers",
    items: data.map((organizer) => ({
      id: `youngOrganizer:${organizer.id}`,
      title: organizer.name,
      description: `${copy.activeEvents} ${organizer.activeCount}`,
      href: youngOrganizerHref(organizer.id),
    })),
  };
}

export async function searchRooms(
  search: string,
  locale: AppLocale,
  limit: number,
): Promise<GlobalSearchResultGroup> {
  const matches = await getRoomMapDirectory(locale, search);
  const copy = getMessages(locale).roomMap;
  return {
    type: "rooms",
    items: matches.slice(0, limit).map((room) => ({
      id: `room:${room.code}`,
      title: room.code,
      description: roomMatchDescription(room, copy.floorName),
      href: roomDestination(room.code).href,
    })),
  };
}
