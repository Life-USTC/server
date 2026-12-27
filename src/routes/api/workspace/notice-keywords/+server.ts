import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { noticeKeywordsRoute } from "@/lib/api/routes/workspace-reminders";

export const GET: RequestHandler = observedSvelteRoute(noticeKeywordsRoute);
export const PUT: RequestHandler = GET;
