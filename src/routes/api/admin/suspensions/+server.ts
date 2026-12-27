import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import {
  getAdminSuspensionsRoute,
  postAdminSuspensionRoute,
} from "@/lib/api/routes/admin-suspensions";

export const GET = observedSvelteRoute(getAdminSuspensionsRoute);
export const POST = observedSvelteRoute(postAdminSuspensionRoute);
