import type { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { getPrisma, prisma, withUserDbContext } from "@/lib/db/prisma";
import { paginatedQuery } from "@/lib/query-pagination";
import {
  attachHomeworkCompletionsForViewer,
  homeworkItemInclude,
  homeworkItemResponse,
  homeworkItemSummarySelect,
  withHomeworkCompletionRequiredForViewer,
  withHomeworkCompletionsForViewer,
} from "./homework-read-model";

type SectionHomeworkListInput = {
  includeDeleted?: boolean;
  locale?: AppLocale;
  sectionIds: readonly number[];
};

type SectionHomeworkItemInput = SectionHomeworkListInput & {
  viewerUserId?: string | null;
};

type SectionHomeworkListWithViewerInput = SectionHomeworkListInput & {
  userId?: string | null;
};

type SectionHomeworkPageInput = SectionHomeworkItemInput & {
  pagination: { page: number; pageSize: number };
};

type SectionHomeworkPageWithViewerInput = SectionHomeworkListWithViewerInput & {
  pagination: { page: number; pageSize: number };
};

type HomeworkSectionReferencesInput = {
  sectionId?: number | null;
  sectionIds?: readonly number[];
  sectionJwId?: number | null;
};

type HomeworkSectionReferencesError = "invalid" | "not_found";

const homeworkAuditActorSelect = {
  id: true,
  image: true,
  name: true,
  username: true,
} as const;

const homeworkAuditLogSelect = {
  action: true,
  createdAt: true,
  id: true,
  metadata: true,
  targetId: true,
  user: { select: homeworkAuditActorSelect },
  userId: true,
} as const satisfies Prisma.AuditLogSelect;

type HomeworkAuditRow = Prisma.AuditLogGetPayload<{
  select: typeof homeworkAuditLogSelect;
}>;

export function homeworkSectionWhere(sectionIds: readonly number[]) {
  return sectionIds.length === 1
    ? { sectionId: sectionIds[0] }
    : { sectionId: { in: [...sectionIds] } };
}

export async function resolveHomeworkSectionIds({
  sectionId,
  sectionIds,
  sectionJwId,
}: HomeworkSectionReferencesInput): Promise<
  | { ok: true; sectionIds: number[] }
  | { ok: false; error: HomeworkSectionReferencesError }
> {
  const resolvedSectionIds = [...(sectionIds ?? [])];
  if (sectionId != null) {
    resolvedSectionIds.push(sectionId);
  }

  if (sectionJwId != null) {
    const section = await prisma.section.findUnique({
      where: { jwId: sectionJwId },
      select: { id: true },
    });
    if (!section) {
      return { ok: false, error: "not_found" };
    }
    resolvedSectionIds.push(section.id);
  }

  return resolvedSectionIds.length > 0
    ? { ok: true, sectionIds: resolvedSectionIds }
    : { ok: false, error: "invalid" };
}

export async function listSectionHomeworkItems({
  includeDeleted = false,
  includeDescription = false,
  locale = DEFAULT_LOCALE,
  sectionIds,
  viewerUserId,
}: SectionHomeworkItemInput & { includeDescription?: boolean }) {
  const loadHomeworks = () =>
    getPrisma(locale).homework.findMany({
      where: {
        ...homeworkSectionWhere(sectionIds),
        ...(includeDeleted ? {} : { deletedAt: null }),
      },
      select: {
        ...homeworkItemSummarySelect(),
        ...(includeDescription && {
          description: { select: { content: true } },
        }),
      },
      orderBy: [
        { submissionDueAt: "asc" },
        { createdAt: "desc" },
        { id: "asc" },
      ],
    });

  if (!viewerUserId) {
    const homeworks = await loadHomeworks();
    const withCompletions = attachHomeworkCompletionsForViewer(homeworks, []);
    return (
      await withHomeworkCompletionRequiredForViewer(withCompletions, null)
    ).map(homeworkItemResponse);
  }

  const [homeworks, completions] = await Promise.all([
    loadHomeworks(),
    withUserDbContext(viewerUserId, (tx) =>
      tx.homeworkCompletion.findMany({
        where: {
          userId: viewerUserId,
          homework: {
            ...homeworkSectionWhere(sectionIds),
            ...(includeDeleted ? {} : { deletedAt: null }),
          },
        },
        select: { homeworkId: true, completedAt: true },
      }),
    ),
  ]);

  const withCompletions = attachHomeworkCompletionsForViewer(
    homeworks,
    completions,
  );
  return (
    await withHomeworkCompletionRequiredForViewer(withCompletions, viewerUserId)
  ).map(homeworkItemResponse);
}

export async function listSectionHomeworkPage({
  includeDeleted = false,
  locale = DEFAULT_LOCALE,
  pagination,
  sectionIds,
  viewerUserId,
}: SectionHomeworkPageInput) {
  const client = getPrisma(locale);
  const where = {
    ...homeworkSectionWhere(sectionIds),
    ...(includeDeleted ? {} : { deletedAt: null }),
  };
  const page = await paginatedQuery(
    (skip, take) =>
      client.homework.findMany({
        where,
        select: homeworkItemSummarySelect(),
        orderBy: [
          { submissionDueAt: "asc" },
          { createdAt: "desc" },
          { id: "asc" },
        ],
        skip,
        take,
      }),
    () => client.homework.count({ where }),
    pagination.page,
    pagination.pageSize,
  );
  const homeworks = await withHomeworkCompletionsForViewer(
    page.data,
    viewerUserId,
  );
  const homeworksWithRequirement =
    await withHomeworkCompletionRequiredForViewer(homeworks, viewerUserId);
  return {
    ...page,
    data: homeworksWithRequirement.map(homeworkItemResponse),
  };
}

export async function listSectionHomeworkAuditLogs(
  sectionIds: readonly number[],
) {
  if (sectionIds.length === 0) return [];
  const rows = await prisma.auditLog.findMany({
    where: {
      action: {
        in: ["homework_create", "homework_update", "homework_delete"],
      },
      targetType: "homework",
      OR: sectionIds.map((sectionId) => ({
        metadata: { path: ["sectionId"], equals: sectionId },
      })),
    },
    select: homeworkAuditLogSelect,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return rows.map((row) => homeworkAuditLogResponse(row));
}

function homeworkAuditLogResponse(
  row: HomeworkAuditRow,
  fallbackSectionId?: number,
) {
  const metadata =
    typeof row.metadata === "object" && row.metadata !== null
      ? (row.metadata as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    action:
      row.action === "homework_create"
        ? ("created" as const)
        : row.action === "homework_update"
          ? ("updated" as const)
          : ("deleted" as const),
    titleSnapshot:
      typeof metadata.titleSnapshot === "string"
        ? metadata.titleSnapshot
        : null,
    createdAt: row.createdAt,
    sectionId:
      typeof metadata.sectionId === "number"
        ? metadata.sectionId
        : (fallbackSectionId ?? Number(metadata.sectionId)),
    homeworkId: row.targetId,
    actorId: row.userId,
    actor: row.user,
  };
}

async function loadHomeworkAuditRowsForHomework(homeworkId: string) {
  return prisma.auditLog.findMany({
    where: {
      action: {
        in: ["homework_create", "homework_update", "homework_delete"],
      },
      targetType: "homework",
      targetId: homeworkId,
    },
    select: homeworkAuditLogSelect,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function getSectionHomeworkAuditLogs(
  homeworkId: string,
  sectionId: number,
) {
  const rows = await loadHomeworkAuditRowsForHomework(homeworkId);
  return rows.map((row) => homeworkAuditLogResponse(row, sectionId));
}

export async function getSectionHomeworkDetail(input: {
  includeHistory?: boolean;
  homeworkId: string;
  locale?: AppLocale;
  userId?: string | null;
}) {
  const homework = await getPrisma(
    input.locale ?? DEFAULT_LOCALE,
  ).homework.findFirst({
    where: { id: input.homeworkId, deletedAt: null },
    include: homeworkItemInclude(),
  });
  if (!homework) return null;

  const [homeworkWithCompletion, auditLogs] = await Promise.all([
    withHomeworkCompletionsForViewer([homework], input.userId),
    input.includeHistory === false
      ? []
      : getSectionHomeworkAuditLogs(homework.id, homework.sectionId),
  ]);
  const [item] = await withHomeworkCompletionRequiredForViewer(
    homeworkWithCompletion,
    input.userId,
  );
  if (!item) return null;
  return {
    auditLogs,
    homework: homeworkItemResponse(item),
  };
}

export async function listSectionHomeworks({
  includeDeleted = false,
  locale = DEFAULT_LOCALE,
  sectionIds,
  userId,
}: SectionHomeworkListWithViewerInput) {
  const [viewer, homeworks] = await Promise.all([
    getViewerContext({
      includeAdmin: true,
      userId: userId ?? null,
    }),
    listSectionHomeworkItems({
      includeDeleted,
      includeDescription: true,
      locale,
      sectionIds,
      viewerUserId: userId,
    }),
  ]);

  return { viewer, homeworks };
}

export async function listSectionHomeworkPageWithViewer({
  includeDeleted = false,
  locale = DEFAULT_LOCALE,
  pagination,
  sectionIds,
  userId,
}: SectionHomeworkPageWithViewerInput) {
  const [viewer, page] = await Promise.all([
    getViewerContext({
      includeAdmin: true,
      userId: userId ?? null,
    }),
    listSectionHomeworkPage({
      includeDeleted,
      locale,
      pagination,
      sectionIds,
      viewerUserId: userId,
    }),
  ]);

  return { ...page, viewer };
}
