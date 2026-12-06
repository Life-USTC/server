/** Business freshness, retained fallback, and KV edge reads are separate clocks. */
export type CachePolicy = {
  freshSeconds: number;
  retainSeconds: number;
  edgeSeconds: number;
};

export const CACHE_POLICIES = {
  catalog: { freshSeconds: 86_400, retainSeconds: 86_400, edgeSeconds: 30 },
  calendar: { freshSeconds: 1_800, retainSeconds: 86_400, edgeSeconds: 60 },
  weather: { freshSeconds: 900, retainSeconds: 3_600, edgeSeconds: 30 },
} as const satisfies Record<string, CachePolicy>;
