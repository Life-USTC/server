import type { BuildingPlan } from "./floor-schema";

const plans = new Map<string, Promise<BuildingPlan>>();

export function buildingFloors(id: string) {
  const cached = plans.get(id);
  if (cached) return cached;
  const request = fetch(`/atlas/indoor/${encodeURIComponent(id)}.json`)
    .then(async (res) => {
      if (!res.ok) throw new Error(`Missing floor plan for ${id}`);
      // Load the validator only when a building plan is requested.
      const [plan, { buildingPlanSchema }] = await Promise.all([
        res.json(),
        import("./floor-schema"),
      ]);
      return buildingPlanSchema.parse(plan);
    })
    .catch((error) => {
      plans.delete(id);
      throw error;
    });
  plans.set(id, request);
  return request;
}
