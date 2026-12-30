import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { deleteCommentBatchRoute } from "@/lib/api/routes/comment-batch-route";

export const DELETE = observedSvelteRoute(deleteCommentBatchRoute);
