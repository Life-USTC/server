import type { Prisma } from "@/generated/prisma/client";
import type { DescriptionTargetWhere } from "./description-targets";

type RevisionTarget =
  | { existing: { id: string; content: string } }
  | { where: DescriptionTargetWhere };

export async function writeDescriptionRevision<
  Include extends Prisma.DescriptionInclude,
>(
  tx: Prisma.TransactionClient,
  {
    content,
    include,
    target,
    userId,
  }: {
    content: string;
    include?: Include;
    target: RevisionTarget;
    userId: string;
  },
) {
  const data = {
    content,
    lastEditedAt: new Date(),
    lastEditedById: userId,
  };
  const description =
    "existing" in target
      ? await tx.description.update({
          where: { id: target.existing.id },
          data,
          include,
        })
      : await tx.description.create({
          data: { ...data, ...target.where },
          include,
        });

  await tx.descriptionEdit.create({
    data: {
      descriptionId: description.id,
      editorId: userId,
      previousContent: "existing" in target ? target.existing.content : null,
      nextContent: content,
    },
  });
  return description;
}
