export interface DirectoryRow {
  key: string;
  name: string;
  cat: string;
  campus?: string;
  ref?: string;
  terms?: string;
  parent?: string;
  refParent?: string;
  legacyKeys?: string[];
  tile?: number[];
  address?: string;
  former?: string;
  level?: number;
  refBasis?: string;
  nameSource?: string;
  id?: string;
  p?: number[];
}

export interface VenueChild extends DirectoryRow {
  parent: string;
  address: string;
  terms: string;
}

export interface DirectoryOverride extends Partial<DirectoryRow> {
  approximate?: boolean;
  anchorHeight?: number;
}

export interface SuppressedVenue {
  ref: string;
  alias?: string;
  name?: string;
}

// Apply the same corrections when building browser features or server links.
export function addVenueChild(
  directory: Record<string, DirectoryRow>,
  id: string,
  venue: VenueChild,
) {
  directory[id] = { ...venue, campus: directory[venue.parent]?.campus };
}

export function venueOverride(
  row: DirectoryRow,
  { terms = "", ...override }: DirectoryOverride,
  eventLocations: readonly string[] = [],
): DirectoryRow {
  return {
    ...row,
    ...override,
    terms: [
      ...new Set(
        [row.terms, row.name, terms, ...eventLocations].filter(Boolean),
      ),
    ].join(" "),
  };
}

export function directoryKeys(
  id: string,
  row: Pick<DirectoryRow, "key" | "legacyKeys">,
  suppressed: Readonly<Record<string, SuppressedVenue>>,
): [string, string][] {
  const redirect = suppressed[id];
  const target = redirect?.ref ?? id;
  return [id, row.key, redirect?.alias, ...(row.legacyKeys || [])].flatMap(
    (key) => (key ? [[key, target]] : []),
  );
}
