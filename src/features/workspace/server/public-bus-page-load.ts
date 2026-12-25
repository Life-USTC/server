import { feederRoutes } from "@/features/campus-map/server/feeder-routes";
import { shuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import { getPublicBusPageCopy } from "@/features/workspace/server/workspace-page-copy";
import type { WorkspacePageLoadEvent } from "@/features/workspace/server/workspace-page-load-types";
import { getBusTabData } from "@/features/workspace/server/workspace-tab-data";

export async function loadPublicBusPage({ locals }: WorkspacePageLoadEvent) {
  const bus = await getBusTabData(null, locals.locale);

  return {
    bus: bus.data,
    feederRoutes,
    shuttleThumbnails: shuttleThumbnails(bus.tables),

    copy: getPublicBusPageCopy(locals.locale),
    locale: locals.locale,
    signedIn: false,
  };
}
