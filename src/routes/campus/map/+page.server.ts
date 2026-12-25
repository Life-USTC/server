import type { PageServerLoad } from "./$types";
export const load: PageServerLoad = () => ({
  shellTemplate: "campus-map" as const,
});
