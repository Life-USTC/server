import type {
  ArchitectureFeature,
  ArchitecturePlan,
  ArchitectureSurface,
} from "./architecture-types";

export type Point = [x: number, y: number];
export type Bounds = [left: number, bottom: number, right: number, top: number];
export type Ring = Point[];
export type Polygon = Ring[];
export type MultiPolygon = Polygon[];

export interface Camera {
  w: number;
  h: number;
  cx: number;
  cy: number;
  zoom: number;
  theta: number;
  tilt: number;
}

export type CameraTarget = Pick<Camera, "cx" | "cy" | "zoom">;
export type Projection = (point: Point) => Point;

export interface IndoorFacility {
  kind: "entry" | "stairs" | "lift";
  p: Point;
  angle?: number;
}

export interface IndoorPlan {
  outline: Ring;
  holes: Ring[];
  extra: Ring[];
  rooms: Record<string, { ring: Ring; center: Point; inset?: Ring }>;
  facilities?: IndoorFacility[];
}

export type IndoorPlans = Record<string, IndoorPlan>;

export interface CampusFeature extends ArchitectureFeature {
  id: string;
  name: string;
  kind: string;
  cat: string;
  p: Point;
  campus?: string;
  poly?: MultiPolygon;
  path?: Point[][];
  h?: number;
  lv?: number;
  skin?: number;
  parts?: string[];
  court?: Ring;
  how?: string;
  indoor?: IndoorPlans;
  hasPlan?: boolean;
  localMesh?: boolean;
  openSpace?: boolean;
  osm?: string;
  parent?: string;
}

export type WorldFeature = CampusFeature & { campus: string };

export interface CampusRoad {
  id: string;
  type: "road" | "walk";
  w: number;
  pts: Point[];
  name?: string;
}

export interface CampusSurface extends ArchitectureSurface {
  id: string;
  type: "grass" | "pitch" | "paved" | "water" | "line" | "track" | "court";
  poly: MultiPolygon;
}

export interface CampusSource<F extends CampusFeature = CampusFeature> {
  id: string;
  name: string;
  center: Point;
  bounds: Bounds;
  border: MultiPolygon;
  buildings: number;
  features: F[];
  roads: CampusRoad[];
  surfaces: CampusSurface[];
  architecture?: ArchitecturePlan;
}

export interface Campus<F extends CampusFeature = WorldFeature>
  extends CampusSource<F> {
  origin: Point;
  extent: Bounds;
  mid: Point;
}

export interface World<
  F extends CampusFeature = WorldFeature,
  S extends Campus<F> = Campus<F>,
> {
  sites: S[];
  features: F[];
  byId: Map<string, F>;
  index: Record<string, S>;
  extents: Record<string, Bounds>;
}
