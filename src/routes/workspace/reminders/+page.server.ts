import { loadInbox } from "@/features/workspace/server/inbox-page";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = loadInbox;
