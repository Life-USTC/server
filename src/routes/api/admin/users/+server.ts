import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getAdminUsersRoute } from "@/lib/api/routes/admin-users";

export const GET = observedSvelteRoute(getAdminUsersRoute);
