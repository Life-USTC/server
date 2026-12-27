type Floor = {
  outline: number[][];
  rooms: Record<string, { ring: number[][]; center: number[] }>;
  facilities?: {
    kind: "entry" | "stairs" | "lift";
    p: [east: number, north: number];
    angle?: number;
  }[];
};

const plans = new Map<string, Promise<Record<string, Floor>>>();

export function buildingFloors(id: string) {
  const cached = plans.get(id);
  if (cached) return cached;
  const request = fetch(`/atlas/indoor/${encodeURIComponent(id)}.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`Missing floor plan for ${id}`);
      return res.json() as Promise<Record<string, Floor>>;
    })
    .catch((error) => {
      plans.delete(id);
      throw error;
    });
  plans.set(id, request);
  return request;
}
