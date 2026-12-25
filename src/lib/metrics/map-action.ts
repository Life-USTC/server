import { trackingProtectionEnabled } from "./web-visit";

export const MAP_ACTION_PATH = "/_internal/map-action";
export const MAP_ACTION_HEADER = "x-life-map-action";
const actions = [
  "search",
  "place",
  "room",
  "floor",
  "route",
  "schedule",
] as const;
export type MapAction = (typeof actions)[number];

export function isMapAction(value: string | null): value is MapAction {
  return actions.some((action) => action === value);
}

export function reportMapAction(action: MapAction) {
  if (trackingProtectionEnabled() || !isMapAction(action)) return;
  void fetch(MAP_ACTION_PATH, {
    method: "POST",
    headers: { [MAP_ACTION_HEADER]: action },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
    redirect: "error",
  }).catch(() => {});
}
