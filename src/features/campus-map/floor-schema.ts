import * as z from "zod/mini";

const point = z.tuple([z.number(), z.number()]);
const ring = z.array(point).check(z.minLength(3));
const room = z.object({
  ring,
  center: point,
  inset: z.optional(ring),
});
const facility = z.object({
  kind: z.enum(["entry", "stairs", "lift"]),
  p: point,
  angle: z.optional(z.number()),
});
const floor = z.object({
  outline: ring,
  holes: z.array(ring),
  extra: z.array(ring),
  rooms: z.record(z.string(), room),
  facilities: z.optional(z.array(facility)),
});

export const buildingPlanSchema = z
  .record(z.string().check(z.regex(/^[1-9]\d*$/)), floor)
  .check(z.refine((plan) => Object.keys(plan).length > 0, "No floors"));

export type BuildingPlan = z.infer<typeof buildingPlanSchema>;
