import source from "../data/search.json";

export type RoomReference = [site: string, name: string];

export interface RoomBuilding {
  siteKey: string;
  campus: string;
  names: string[];
  codes: string[];
  prefix?: string;
  bare?: boolean;
  campusBare?: boolean;
}

export interface RoomCatalog {
  campuses: Readonly<Record<string, readonly string[]>>;
  buildings: readonly RoomBuilding[];
  reported?: Readonly<Record<string, RoomReference>>;
  aliases?: Readonly<Record<string, string>>;
}

function reference(code: string, values: readonly string[]): RoomReference {
  if (values.length !== 2)
    throw new Error("Invalid room reference for " + code);
  return [values[0], values[1]];
}

const campuses: RoomCatalog["campuses"] = source.campuses;
const catalog = {
  ...source,
  campuses,
  reported: Object.fromEntries(
    Object.entries(source.reported).map(([code, values]) => [
      code,
      reference(code, values),
    ]),
  ),
} satisfies RoomCatalog;

export default catalog;
