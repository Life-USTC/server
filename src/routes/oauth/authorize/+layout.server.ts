import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = () => ({
  shellTemplate: "focused" as const,
});
