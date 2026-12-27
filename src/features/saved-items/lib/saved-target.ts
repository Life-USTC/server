import { activityHref } from "@/features/activities/lib/activity";
import { roomDestination } from "@/features/campus-map/room-destination";

/** The id is always the public detail identifier, never a bookmark row id. */
export const savedItemPaths = {
  section: "/catalog/sections",
  course: "/catalog/courses",
  teacher: "/catalog/teachers",
  event: "/activities",
  organizer: "/catalog/young-organizers",
  publication: "/news",
  room: "/campus/map",
} as const;

export type SavedItemType = keyof typeof savedItemPaths;
export type SavedTarget = { type: SavedItemType; id: string };
export type EventReminders = {
  remindSignup: boolean;
  remindDeadline: boolean;
  remindStart: boolean;
};
export type SavedItemState = SavedTarget & { saved: boolean };

export function savedTargetPath({ type, id }: SavedTarget) {
  if (type === "room") return roomDestination(id).href;
  if (type === "event") return activityHref(id);
  return `${savedItemPaths[type]}/${encodeURIComponent(id)}`;
}

export function savedItemEndpoint({ type, id }: SavedTarget) {
  return `/api/workspace/saved-items/${type}/${encodeURIComponent(id)}`;
}
