import type { Prisma } from "@/generated/prisma/client";
import { prisma, withUserDbContext } from "@/lib/db/prisma";

export type CommentDbClient = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "comment"
>;

export async function withCommentDbContext<T>(
  viewerUserId: string | null,
  action: (client: CommentDbClient) => Promise<T>,
): Promise<T> {
  if (viewerUserId) {
    return withUserDbContext(viewerUserId, action);
  }

  return action(prisma);
}

export function withCommentWrite<T>(
  userId: string,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return withUserDbContext(userId, async (tx) => {
    // Account deletion locks the user before clearing comments, reactions and
    // files. Take locks in that order too. Other writes can share the user lock.
    const [actor] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${userId} FOR KEY SHARE
    `;
    if (!actor) return { ok: false, error: "forbidden" } as const;
    return action(tx);
  });
}
