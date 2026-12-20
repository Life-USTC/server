import {
  getPrismaClient,
  requireAdminPage,
} from "@/features/admin/server/admin-page-auth";
import { loadBusStaticPayload } from "@/features/bus/lib/bus-static-source";
import type { BusStaticPayload } from "@/features/bus/lib/bus-types";
import { reviewBusCalendar } from "@/features/bus/server/bus-release-review";
import type { AppLocale } from "@/i18n/config";
import { logAppEvent } from "@/lib/log/app-logger";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";

export async function getAdminBusPage(
  request: Request,
  locale: AppLocale,
  review: boolean,
) {
  await requireAdminPage(request);
  const prisma = await getPrismaClient();
  const [versions, active, publications] = await Promise.all([
    prisma.busScheduleVersion.findMany({
      select: {
        id: true,
        key: true,
        title: true,
        checksum: true,
        isEnabled: true,
        importedAt: true,
        effectiveFrom: true,
        effectiveUntil: true,
        sourceMessage: true,
        _count: { select: { trips: true } },
      },
      orderBy: { importedAt: "desc" },
    }),
    prisma.busScheduleVersion.findMany({
      where: { isEnabled: true },
      select: {
        id: true,
        checksum: true,
        updatedAt: true,
        importedAt: true,
        rawJson: true,
      },
      orderBy: { importedAt: "desc" },
    }),
    prisma.publication.findMany({
      where: {
        sourceId: "university",
        deletedAt: null,
        currentRevision: { isTombstone: false },
        OR: [
          { title: { contains: "班车" } },
          { title: { contains: "校车" } },
          { summary: { contains: "班车" } },
          { summary: { contains: "校车" } },
          {
            title: { contains: "考试" },
            currentRevision: { bodyText: { contains: "班车" } },
          },
        ],
      },
      select: {
        id: true,
        canonicalUrl: true,
        title: true,
        currentRevision: { select: { observedAt: true } },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 24,
    }),
  ]);
  const covered = new Set(
    active.flatMap((v) => {
      const p = v.rawJson as BusStaticPayload;
      return [
        p.message?.url,
        ...Object.values(p.calendar?.tables ?? {}).map((t) => t.url),
      ];
    }),
  );
  const notices = publications
    .flatMap((p) => {
      const date = p.currentRevision?.observedAt;
      if (
        !date ||
        (covered.has(p.canonicalUrl) && active[0]?.importedAt >= date)
      )
        return [];
      return [
        {
          id: p.id,
          title: p.title,
          date: toShanghaiIsoString(date).slice(0, 10),
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);
  let preview: Awaited<ReturnType<typeof reviewBusCalendar>> | null = null;
  if (review) {
    try {
      preview = await reviewBusCalendar(
        await loadBusStaticPayload(),
        active,
        versions,
        locale,
      );
    } catch (error) {
      logAppEvent(
        "warn",
        "Shuttle calendar review unavailable",
        { source: "life-ustc-static" },
        error,
      );
    }
  }
  return {
    notices,
    preview,
    review,
    versions: versions.map((version) => ({
      id: version.id,
      key: version.key,
      title: version.title,
      isEnabled: version.isEnabled,
      sourceMessage: version.sourceMessage,
      tripCount: version._count.trips,
      importedAt: toShanghaiIsoString(version.importedAt),
      effectiveFrom: version.effectiveFrom
        ? toShanghaiIsoString(version.effectiveFrom)
        : null,
      effectiveUntil: version.effectiveUntil
        ? toShanghaiIsoString(version.effectiveUntil)
        : null,
    })),
  };
}
