import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../../../messages/en-us.json";
import zhCnMessages from "../../../../../messages/zh-cn.json";
import type { PageServerLoad } from "./$types";

const messages = {
  "zh-cn": zhCnMessages,
  "en-us": enUsMessages,
} satisfies Record<AppLocale, typeof enUsMessages>;

export const load: PageServerLoad = async ({ locals, depends }) => {
  depends("bus:map");
  const copy = messages[locals.locale];
  return {
    copy: {
      busDayType: copy.bus.dayType,
      busMap: { ...copy.busMap, allRoutes: copy.bus.allRoutesLabel },
      metadata: copy.metadata.pages,
    },

    data: await (
      await import("@/features/bus/server/bus-transit-map")
    ).getBusMapData({ locale: locals.locale }),
    locale: locals.locale,
  };
};
