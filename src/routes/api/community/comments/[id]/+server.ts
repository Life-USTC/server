import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import {
  deleteCommentRoute,
  patchCommentRoute,
} from "@/lib/api/routes/comment-mutation-routes";
import { getCommentRoute } from "@/lib/api/routes/comments-thread-route";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler =
  observedSvelteRouteWithParams(getCommentRoute);

export const PATCH: RequestHandler =
  observedSvelteRouteWithParams(patchCommentRoute);

export const DELETE: RequestHandler =
  observedSvelteRouteWithParams(deleteCommentRoute);
