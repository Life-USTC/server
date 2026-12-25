import directory from "../data/directory.json";
import services from "../data/services.json";

const places: Record<string, { name: string }> = directory;

export const feederRoutes = Object.entries(services.feeders).map(
  ([
    name,
    { title, titleEn, transferEn, line, hours, source, transfer, stops, drop },
  ]) => ({
    id: name,
    title,
    titleEn,
    transferEn,
    line,
    hours,
    source,
    transfer,
    origins: services.stopOptions.filter(
      (stop) =>
        services.campusForStop[
          String(stop) as keyof typeof services.campusForStop
        ] === stops[0].split(".")[0],
    ),
    stops: [...stops, drop].map((id) => ({ id, name: places[id].name })),
  }),
);

export type FeederRoute = (typeof feederRoutes)[number];
