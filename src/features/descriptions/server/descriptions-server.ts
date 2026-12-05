import {
  type DescriptionTargetType,
  resolveDescriptionTarget,
} from "@/features/descriptions/server/description-targets";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { prisma } from "@/lib/db/prisma";
import {
  type DescriptionPayload,
  type DescriptionViewer,
  emptyDescriptionPayload,
  serializeDescriptionHistory,
  serializeDescriptionRecord,
} from "./description-payload";

type ResolvedDescriptionTarget = NonNullable<
  ReturnType<typeof resolveDescriptionTarget>
>;

export async function getDescriptionPayload(
  targetType: DescriptionTargetType,
  targetId: number | string,
  viewerOverride?: DescriptionViewer,
  options: { includeHistory?: boolean } = {},
): Promise<DescriptionPayload> {
  const target = resolveDescriptionTarget(targetType, targetId);
  const viewer =
    viewerOverride ?? (await getViewerContext({ includeAdmin: false }));

  if (!target) {
    return emptyDescriptionPayload(viewer);
  }

  return getResolvedDescriptionPayload(target, viewer, options);
}

export async function getResolvedDescriptionPayload(
  target: ResolvedDescriptionTarget,
  viewerOverride?: DescriptionViewer,
  { includeHistory = true }: { includeHistory?: boolean } = {},
): Promise<DescriptionPayload> {
  const viewer =
    viewerOverride ?? (await getViewerContext({ includeAdmin: false }));

  const description = await prisma.description.findFirst({
    where: target.where,
    select: {
      id: true,
      content: true,
      updatedAt: true,
      lastEditedAt: true,
      lastEditedById: true,
    },
  });

  const [lastEditedBy, history] = await Promise.all([
    description?.lastEditedById
      ? prisma.user.findUnique({
          where: { id: description.lastEditedById },
          select: { id: true, name: true, image: true, username: true },
        })
      : null,
    description && includeHistory
      ? prisma.descriptionEdit.findMany({
          where: { descriptionId: description.id },
          include: {
            editor: {
              select: { id: true, name: true, image: true, username: true },
            },
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 20,
        })
      : [],
  ]);

  return {
    description: serializeDescriptionRecord(
      description && { ...description, lastEditedBy },
    ),
    history: serializeDescriptionHistory(history),
    viewer,
  };
}
