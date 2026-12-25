import { roomDestination } from "@/features/campus-map/room-destination";
import { roomMatchDescription } from "@/features/rooms/lib/room-map-types";
import { getRoomMapDirectory } from "@/features/rooms/server/room-map-directory";
import { youngDateRange } from "@/features/young/lib/young-event-display";
import {
  nextYoungEventChange,
  youngEventStatus,
} from "@/features/young/lib/young-event-status";
import { youngDetailHref } from "@/features/young/lib/young-navigation";
import { youngOrganizerHref } from "@/features/young/lib/young-organization-filter";
import { searchYoungEventHeadlines } from "@/features/young/server/young-event-service";
import { searchYoungOrganizerNames } from "@/features/young/server/young-organizer-service";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import type { GlobalSearchResultGroup } from "./global-search-types";

export async function searchYoungEvents(
  search: string,
  locale: AppLocale,
  limit: number,
): Promise<GlobalSearchResultGroup> {
  const data = await searchYoungEventHeadlines(search, limit);
  const copy = getMessages(locale).youngEvents;
  const now = Date.now();
  return {
    type: "youngEvents",
    items: data.map((event) => {
      // Project the clock after reading the cached public facts. An activity
      // can be in progress and still accepting registrations.
      recordPublicDataDeadline(nextYoungEventChange(event, now));
      const { label, signupLabel } = youngEventStatus(event, now, copy);
      return {
        id: `youngEvent:${event.youngId}`,
        title: event.name,
        description: [
          youngDateRange(event.startAt, event.endAt, copy) ?? copy.unknownTime,
          label,
          signupLabel !== label && signupLabel,
          event.location,
        ]
          .filter(Boolean)
          .join(" · "),
        href: youngDetailHref(event.youngId),
      };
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
