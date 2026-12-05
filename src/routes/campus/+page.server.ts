import { getDemoView } from "@/features/demo/server/demo-workspace";
import type { PageServerLoad } from "./$types";

// Pure public directory: never read a principal, personal summary or business API.
export const load: PageServerLoad = ({ locals }) => ({
  pageDemo: locals.demo ?? null,
  campusDemo: locals.demo ? getDemoView(locals.demo, locals.locale) : null,
  pageLocale: locals.locale,
});
