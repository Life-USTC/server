import type { Point } from "@life-ustc/campus-map";
import network from "../data/network.json";

export type RailScheduleRow = [mode: string, first: string, last: string];
export type RailFacility = "lift" | "escalator";
export type RailHub = "plane" | "train";

export type RailExit = {
  ref: string;
  p: Point;
  walk?: Point[];
  line?: string;
  facility?: RailFacility;
  closed?: boolean;
};

export type RailHall = {
  line: string;
  axis: [Point, Point];
  width: number;
  passageWidth: number;
};

export type RailStation = {
  p: Point;
  url: string;
  tables: Record<string, Record<string, RailScheduleRow[]>>;
  platforms: Partial<Record<string, Point>>;
  exits?: RailExit[];
  halls?: RailHall[];
  hub?: RailHub;
};

type RailRoute = {
  color: string;
  names: string[];
  paths?: Point[][];
};

type RailNetwork = {
  stations: Record<string, RailStation>;
  routes: Record<string, RailRoute>;
};

// The JSON import infers arrays and widens string literals. Check the
// lengths and allowed values once while retaining the original objects.
type JsonData<T> = T extends string
  ? string
  : T extends (infer Item)[]
    ? JsonData<Item>[]
    : T extends object
      ? { [Key in keyof T]: JsonData<T[Key]> }
      : T;

function assertRailNetwork(
  data: JsonData<RailNetwork>,
): asserts data is RailNetwork {
  const point = (p: number[]) => p.length === 2;
  for (const [name, route] of Object.entries(data.routes)) {
    if (
      !/^#[\da-f]{6}$/i.test(route.color) ||
      route.names.some((station) => !Object.hasOwn(data.stations, station)) ||
      route.paths?.some((path) => !path.every(point))
    )
      throw new Error(`Invalid metro geometry for ${name}`);
  }
  for (const [name, station] of Object.entries(data.stations)) {
    if (
      !point(station.p) ||
      (station.hub !== undefined &&
        station.hub !== "train" &&
        station.hub !== "plane") ||
      Object.values(station.platforms).some(
        (p) => p !== undefined && !point(p),
      ) ||
      station.exits?.some(
        (exit) =>
          !point(exit.p) ||
          exit.walk?.some((p) => !point(p)) ||
          (exit.facility !== undefined &&
            exit.facility !== "lift" &&
            exit.facility !== "escalator"),
      ) ||
      station.halls?.some(
        (hall) => hall.axis.length !== 2 || !hall.axis.every(point),
      )
    )
      throw new Error(`Invalid metro geometry for ${name}`);
    for (const [line, directions] of Object.entries(station.tables)) {
      if (
        !Object.hasOwn(data.routes, line) ||
        Object.values(directions).some((rows) =>
          rows.some((row) => row.length !== 3),
        )
      )
        throw new Error(`Invalid metro timetable for ${name}`);
    }
  }
}

const railNetwork: JsonData<RailNetwork> = network;
assertRailNetwork(railNetwork);
export const { routes, stations } = railNetwork;
export const stationEntries = Object.entries(stations);
for (const exit of stations["南七里"].exits ?? [])
  exit.closed = !["C", "D", "E"].includes(exit.ref);

export const lines = Object.keys(routes).sort((a, b) =>
  a.localeCompare(b, "zh", { numeric: true }),
);
export const member = (line: string, station: string) =>
  Object.hasOwn(routes, line) &&
  Object.hasOwn(stations, station) &&
  Object.hasOwn(stations[station].tables, line);
export const terminals = new Set(
  lines.flatMap((line) => [routes[line].names[0], routes[line].names.at(-1)]),
);
export const points = (line: string) =>
  routes[line].names.filter((station) => member(line, station));

function chipColor(hex: string) {
  const rgb = (hex.slice(1).match(/../g) ?? []).map((x) => parseInt(x, 16));
  const weights = [0.2126, 0.7152, 0.0722];
  for (let scale = 1; scale > 0; scale -= 0.025) {
    const c = rgb.map((x) => Math.round(x * scale));
    const y = c.reduce(
      (sum, x, i) =>
        sum +
        weights[i] *
          (x <= 10 ? x / 3294.6 : ((x / 255 + 0.055) / 1.055) ** 2.4),
      0,
    );
    if (y <= 0.183) return "rgb(" + c.join(",") + ")";
  }
  return "#000";
}

export const swatches = Object.fromEntries(
  lines.map((line) => [line, chipColor(routes[line].color)]),
);
