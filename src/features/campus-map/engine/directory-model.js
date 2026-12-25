// Apply the same corrections when building browser features or server links.
export function addVenueChild(directory, id, venue) {
  directory[id] = { ...venue, campus: directory[venue.parent]?.campus };
}

export function venueOverride(
  row,
  { terms = "", ...override },
  eventLocations = [],
) {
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

/**
 * @param {string} id
 * @param {{key: string, legacyKeys?: string[]}} row
 * @param {Record<string, {ref: string, alias?: string}>} suppressed
 * @returns {[string, string][]}
 */
export function directoryKeys(id, row, suppressed) {
  const redirect = suppressed[id];
  const target = redirect?.ref ?? id;
  return [id, row.key, redirect?.alias, ...(row.legacyKeys || [])]
    .filter(Boolean)
    .map((key) => [key, target]);
}
