import { mapRecords } from "@/features/campus-map/server/records";
import { mapTransit } from "@/features/campus-map/server/transit";
import type { PageServerLoad } from "./$types";
export const load: PageServerLoad = async () => {
  const [records, transit] = await Promise.all([mapRecords(), mapTransit()]);
  return { shellTemplate: "campus-map" as const, records, transit };
};
