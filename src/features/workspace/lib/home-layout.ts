const layouts = {
  day: ["schedule", "shortcuts", "news", "activities", "weather", "bus"],
  campus: ["news", "activities", "weather", "bus", "schedule", "shortcuts"],
  links: ["shortcuts", "weather", "bus", "schedule", "news", "activities"],
} as const;

type Preset = keyof typeof layouts;
export type HomePanel = (typeof layouts.day)[number];
export type HomeTile = { id: HomePanel; full: boolean };
export const homePresets = Object.keys(layouts) as Preset[];

export function presetTiles(key: Preset): HomeTile[] {
  return layouts[key].map((id) => ({
    id,
    full: key === "day" && id === "schedule",
  }));
}

/** A missing or invalid preference leaves the signed-in two-column layout intact. */
export function readHomeLayout(saved: string | null): HomeTile[] | null {
  if (!saved || saved === "columns") return null;
  const preset = homePresets.find((key) => key === saved);
  if (preset) return presetTiles(preset);

  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return null;
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every(
      (tile) =>
        tile && typeof tile.id === "string" && typeof tile.full === "boolean",
    )
  )
    return null;

  // The old links card held weather and bus, and schedule included shortcuts.
  const legacy = parsed.some(({ id }) => id === "links");
  const tiles = parsed.flatMap(({ id, full }) => {
    if (id === "links")
      return [
        { id: "weather", full },
        { id: "bus", full },
      ];
    if (id === "schedule" && legacy)
      return [
        { id, full },
        { id: "shortcuts", full },
      ];
    return [{ id, full }];
  });
  const names = new Set(tiles.map(({ id }) => id));
  if (
    tiles.length !== layouts.day.length ||
    !layouts.day.every((id) => names.has(id))
  )
    return null;
  return tiles;
}
