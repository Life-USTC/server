/** One platform prefix and explicit resource, object, and projection identity. */
export function cacheKey(resource: string, ...identity: (string | number)[]) {
  const key = ["life-ustc", "cache", "v1", resource, ...identity]
    .map((part) => encodeURIComponent(String(part)))
    .join(":");
  if (new TextEncoder().encode(key).length > 512) {
    throw new RangeError("Cache identity exceeds the KV key limit");
  }
  return key;
}

/** Object property order is irrelevant; ordered sort criteria remain ordered. */
export function canonicalCacheInput(value: unknown): string {
  function normalize(input: unknown): unknown {
    if (input instanceof Date) return input.toISOString();
    if (Array.isArray(input)) return input.map(normalize);
    if (input === null || typeof input !== "object") return input;
    return Object.fromEntries(
      Object.entries(input)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, normalize(entry)]),
    );
  }
  return JSON.stringify(normalize(value));
}
