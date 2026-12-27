import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postCommentRoute } from "@/lib/api/routes/comment-mutation-routes";
import { getCommentsRoute } from "@/lib/api/routes/comments-list-route";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = observedSvelteRoute(getCommentsRoute);
export const POST = observedSvelteRoute(postCommentRoute);
