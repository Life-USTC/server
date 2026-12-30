import type { Point } from "@life-ustc/campus-map";
import data from "../data/services.json";

export type TimePeriod = [start: string, end: string];
export type SourceId = string | number;

export type AvailabilityRow = {
  title: string;
  state: string;
  kind: string;
  detail?: string;
  source?: SourceId | null;
  periods?: TimePeriod[];
  booking?: boolean;
  stop?: string;
  confidence?: string;
};
type HoursRecord =
  | AvailabilityRow
  | (Omit<AvailabilityRow, "state" | "kind" | "periods"> & {
      periods: TimePeriod[];
    });

export type MealService = {
  campus: string;
  place: string | null;
  building?: string;
  title: string;
  days: Record<string, number>;
};

export type StopReference = [
  label: string,
  featureId: string | null,
  detail: string,
  source?: SourceId,
  routeLabel?: string,
];

export type ShuttlePath = {
  points: Point[];
  draft: boolean;
  leave?: string;
  enter?: string;
};

export type FeederSchedule = {
  title: string;
  titleEn: string;
  transfer: string;
  transferEn: string;
  line: string;
  hours: string;
  source: string;
  partial?: boolean;
  stops: string[];
  drop: string;
  path: {
    points: Point[];
    color: string;
    indices: number[];
    turn?: number;
  };
};

type ServiceSnapshot = {
  calendar: Partial<
    Record<
      string,
      {
        summer: boolean;
        exam: boolean;
        holiday: boolean;
        meal: number | null;
        examFrom: string | null;
      }
    >
  >;
  records: Record<string, HoursRecord[] | AvailabilityRow>;
  table: Partial<
    Record<
      string,
      {
        from: string;
        until: string;
        ref: number | string;
        weekdays?: number[];
      }[]
    >
  >;
  services: string[];
  stops: Record<string, string>;
  stopOptions: number[];
  campusForStop: Record<string, string>;
  stopByCampus: Record<string, number>;
  stopInfo: Record<string, Record<string, StopReference>>;
  sources: Record<string, number>;
  signatures: Record<string, number>;
  meals: MealService[];
  defaultTrip: { from: number; to: number };
  areas: Record<string, { name: string; short: string; map: boolean }>;
  groups: Record<string, string[]>;
  adjustments: Record<string, number>;
  sourceLinks: Record<string, string>;
  nearbyMetro: Record<string, string[]>;
  directionStops: Record<string, StopReference>;
  shuttlePaths: Record<string, ShuttlePath>;
  pathExceptions: Record<string, Record<string, ShuttlePath>>;
  accessPaths: Record<string, Point[]>;
  feeders: Record<string, FeederSchedule>;
};

// JSON inference widens tuples to arrays. Check the inferred fields here
// and verify tuple positions against the bundled data in services.test.ts.
type JsonShape<T> = T extends readonly (infer Item)[]
  ? JsonShape<Item>[]
  : T extends object
    ? { [Key in keyof T]: JsonShape<T[Key]> }
    : T;
const snapshot: JsonShape<ServiceSnapshot> = data;
export default snapshot as ServiceSnapshot;
