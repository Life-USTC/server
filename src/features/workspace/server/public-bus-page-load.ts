import { getBusTimetableSnapshot } from "@/features/bus/server/bus-timetable-data";
import { feederRoutes } from "@/features/campus-map/server/feeder-routes";
import { shuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import { getPublicBusPageCopy } from "@/features/workspace/server/workspace-page-copy";
import type { WorkspacePageLoadEvent } from "@/features/workspace/server/workspace-page-load-types";

export async function loadPublicBusPage({ locals }: WorkspacePageLoadEvent) {
  const bus = await getBusTimetableSnapshot({
    locale: locals.locale,
    userId: null,
  });

  return {
    bus: bus?.data ?? null,
    feederRoutes,
    shuttleThumbnails: shuttleThumbnails(bus?.tables),

    copy: getPublicBusPageCopy(locals.locale),
    locale: locals.locale,
    signedIn: false,
  };
}
