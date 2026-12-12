import {
  type DescriptionTargetType,
  resolveDescriptionTarget,
} from "@/features/descriptions/server/description-targets";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { prisma } from "@/lib/db/prisma";
import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";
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

type CourseDescriptionRow = [
  courseId: number,
  id: string | null,
  content: string | null,
  updatedAt: string | null,
  lastEditedAt: string | null,
  editorId: string | null,
  editorName: string,
  editorImage: string | null,
  editorUsername: string | null,
];

function readPublicCourseDescription(
  target: { id: number } | { jwId: number },
) {
  const [column, value] =
    "jwId" in target ? ['c."jwId"', target.jwId] : ["c.id", target.id];
  return withRuntimeDatabaseAdapter("app", async (adapter) => {
    const result = await adapter.queryRaw({
      sql: `SELECT c.id, d.id, d.content, d."updatedAt", d."lastEditedAt",
                   editor.id, COALESCE(editor.name, ''), editor.image, editor.username
            FROM "Course" c
            LEFT JOIN "Description" d ON d."courseId" = c.id
            LEFT JOIN "User" editor ON editor.id = d."lastEditedById"
            WHERE ${column} = $1`,
      args: [value],
      argTypes: [{ scalarType: "int", arity: "scalar" }],
    });
    const row = result.rows[0] as CourseDescriptionRow | undefined;
    if (!row) return null;
    const [
      courseId,
      id,
      content,
      updatedAt,
      lastEditedAt,
      editorId,
      name,
      image,
      username,
    ] = row;
    return {
      courseId,
      description: serializeDescriptionRecord(
        id == null
          ? null
          : {
              id,
              content,
              updatedAt,
              lastEditedAt,
              lastEditedBy:
                editorId == null
                  ? null
                  : { id: editorId, name, image, username },
            },
      ),
    };
  });
}

export async function readPublicCourseDescriptionByJwId(jwId: number) {
  if (getUserRlsTransactionClient()) return null;
  return readPublicCourseDescription({ jwId });
}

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

  const { courseId } = target.where;
  if (
    courseId != null &&
    viewer.userId == null &&
    !includeHistory &&
    !getUserRlsTransactionClient()
  ) {
    const course = await readPublicCourseDescription({ id: courseId });
    return course
      ? { description: course.description, history: [], viewer }
      : emptyDescriptionPayload(viewer);
  }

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
