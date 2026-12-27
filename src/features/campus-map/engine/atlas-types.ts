import type {
  CampusFeature,
  CampusSource,
  DistrictData,
  NearbyData,
  Point,
  Ring,
} from "@life-ustc/campus-map";
import type { DirectoryRow } from "./directory-model";
import type { MapStory } from "./records";
import type { TransitTimetable } from "./rules";

interface AtlasFeature extends CampusFeature {
  alias?: string;
  parent?: string;
  restaurants?: string[];
  hidden?: boolean;
  anonymous?: boolean;
  approximate?: boolean;
  referenceOnly?: boolean;
  archived?: boolean;
  match?: string;
  location?: string;
  address?: string;
  level?: number;
  levelCaution?: string;
  limit?: string;
  ref?: string;
  external?: boolean;
  publicStop?: boolean;
  boardingHint?: string;
  boardingArea?: boolean;
  dropOnly?: boolean;
  gateReported?: boolean;
  openSpace?: boolean;
  hoursTag?: string;
  terms?: string;
}
// Only the join against the directory establishes both navigation keys.
export interface MapFeature extends AtlasFeature {
  campus: string;
  key: string;
}
export type MapCampus = CampusSource<MapFeature>;
export interface RoomEntry {
  fid: string;
  code: string;
  floor: string;
  campus: string;
  key: string;
  name?: string;
  site?: string;
  scheduleOnly?: boolean;
}
export interface MapSearchPin {
  fid: string;
  label: string;
  full?: string;
  room?: string;
  board?: boolean;
  aed?: boolean;
  story?: boolean;
}

interface PlaceProfile {
  key: string;
  name?: string;
  category?: string;
  headline: string;
  description: string;
  sources: string[];
  list: string[];
  links: string[];
  terms: string;
  planRef?: number;
  suppressOriginal?: boolean;
}
export interface MapAssets {
  campuses: Record<string, CampusSource<AtlasFeature>>;
  district: DistrictData;
  rooms: Record<
    string,
    {
      name: string;
      floors: Record<string, { size: Point; rooms: Record<string, Ring> }>;
    }
  >;
  sources: Record<string, [string, string, string?, string?]>;
  style: Record<string, string>;
  profiles: Record<string, PlaceProfile>;
  contained: Record<string, string>;
}
export interface MapInput extends MapAssets {
  lite: boolean;
  loadNearby(): Promise<NearbyData>;
}
export interface MapData extends MapInput {
  campuses: Record<string, MapCampus>;
  transit: TransitTimetable;
  news: MapStory[];
  directory: Record<string, DirectoryRow>;
}

export type MapMode = "2d" | "3d";
export interface MapState {
  mode: MapMode;
  preferred: MapMode;
  campus: string;
  scope: string;
  tab: "places" | "news" | "bus" | "network" | "feeder";
  selected: string;
  room: string;
  floor: string;
  story: string;
  spread: string;
  newsFilter: string;
  topic: string;
  date: string;
  time: string;
  query: string;
  filter: string;
  aed: boolean;
  line: string;
  station: string;
  feeder: string;
  boarding: string;
  from: number;
  to: number;
  rideKey: string;
  stopIdx: number | null;
  savedPlace: { fid: string; room: string } | null;
  tripReturn: {
    from: number;
    to: number;
    key: string;
    index: number;
    text: string;
  } | null;
  layers: {
    labels: boolean;
    gates: boolean;
    service: boolean;
    notices: boolean;
    candidates: boolean;
  };
}
export interface MapReturnView
  extends Pick<MapState, "campus" | "scope" | "filter" | "preferred"> {
  camera: { cx: number; cy: number; zoom: number };
}
