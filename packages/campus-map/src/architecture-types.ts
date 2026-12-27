import type { MultiPolygon, Point, Ring } from "./types";

export type ShapeKey = "box" | "round" | "near" | "canopy";
export type ParkingPose = [east: number, north: number, bearing: number];

export type FeatureMeshDetail = [
  east: number,
  north: number,
  base: number,
  width: number,
  depth: number,
  height: number,
  color: number,
  bearing?: number,
  shape?: ShapeKey,
];

type FacadePanel = [
  startEast: number,
  startNorth: number,
  endEast: number,
  endNorth: number,
  base: number,
  height: number,
  thickness: number,
  color: number,
];

type RoofArray = [
  east: number,
  north: number,
  width: number,
  depth: number,
  count: number,
  bearing: number,
  kind?: "solar" | "sky" | "light",
];

type RecessedRamp = [
  startEast: number,
  startNorth: number,
  endEast: number,
  endNorth: number,
  width: number,
];

type EntranceBay = [
  startEast: number,
  startNorth: number,
  endEast: number,
  endNorth: number,
  height: number,
  depth: number,
];

export type BuildingVolume = [
  base: number,
  top: number,
  wallColor: number,
  footprint?: Ring,
  capColor?: number,
];

export interface ArchitectureFeature {
  details?: FeatureMeshDetail[];
  panels?: FacadePanel[];
  cladding?: Point[][];
  paths?: [width: number, points: Point[]][];
  arrays?: RoofArray[];
  ramp?: RecessedRamp;
  rampLine?: Point[];
  oculus?: [east: number, north: number, radius: number];
  shell?: [east: number, north: number, width: number, depth: number];
  platform?: number | { angle: number; length: number; width: number };
  training?: number;
  lobby?: number;
  angle?: number;
  span?: number;
  entrances?: EntranceBay[];
  roofFrame?: boolean;
  solarRoof?: boolean;
  parking?: ParkingPose[];
  model?: "portal" | "arena" | "complex";
  volumes?: BuildingVolume[];
  terrace?: boolean;
  source?: string;
  baseHeight?: number;
}

export interface ArchitectureSurface {
  courts?: number;
  infield?: boolean;
  goals?: boolean;
  axis?: number;
  sport?: string;
}

interface ArchitectureWalk {
  owner: string;
  points: Point[];
  width: number;
  level: number;
  glass?: boolean;
  arch?: boolean;
  green?: boolean;
  ramp?: boolean;
}

interface ArchitecturePlace extends ArchitectureFeature {
  id: string;
  name: string;
  terms?: string;
  p: Point;
  h: number;
  poly?: MultiPolygon;
}

export interface ArchitecturePlan {
  walks?: ArchitectureWalk[];
  junctions?: [east: number, north: number, radius: number][];
  stairs?: [
    east: number,
    north: number,
    bearing: number,
    width: number,
    height: number,
    owner?: string,
  ][];
  lifts?: [east: number, north: number, height: number][];
  places?: ArchitecturePlace[];
}
