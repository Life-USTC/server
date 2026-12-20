import type { CommentMutationError } from "./comment-mutation-helpers";
import { deleteOwnComments } from "./comment-update-delete";

const messages: Record<CommentMutationError, string> = {
  not_found: "Comment not found",
  locked: "Comment locked",
  suspended: "Suspended",
  forbidden: "Forbidden",
};

export async function deleteOwnCommentsBatch(
  input: Parameters<typeof deleteOwnComments>[0],
) {
  const rows = await deleteOwnComments(input);
  const results = rows.map(({ id, error }) =>
    error
      ? {
          success: false as const,
          id,
          error: { code: error, message: messages[error] },
        }
      : { success: true as const, id },
  );
  return { results };
}
