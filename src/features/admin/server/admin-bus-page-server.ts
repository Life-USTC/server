import type { RequestEvent } from "@sveltejs/kit";
import {
  getAdminBusPage,
  requireAdminPage,
} from "@/features/admin/server/admin-page-data";
import { loadBusStaticPayload } from "@/features/bus/lib/bus-static-source";
import {
  BusReviewChangedError,
  getBusImportFailureStage,
  importBusStaticPayload,
} from "@/features/bus/server/bus-import";
import type { AppLocale } from "@/i18n/config";
import { writeAuditLog } from "@/lib/audit/write-audit-log";
import { invalidateCatalogDataCaches } from "@/lib/cache/cache-generation";
import { withUserDbContext } from "@/lib/db/prisma";
import { logServerActionError } from "@/lib/log/app-logger";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";
import {
  adminBusFailure as failure,
  parseAdminBusVersionId,
  adminBusSuccess as success,
} from "./admin-bus-action-helpers";

const messages = {
  "zh-cn": zhCnMessages,
  "en-us": enUsMessages,
} satisfies Record<AppLocale, typeof enUsMessages>;

type AdminBusEvent = Pick<RequestEvent, "locals" | "request">;

function getCopy(locale: AppLocale) {
  const copy = messages[locale];
  return {
    admin: copy.admin,
    adminBus: copy.adminBus,
    common: copy.common,
    confirmation: copy.confirmation,
  };
}

export const loadAdminBusPage = async ({
  locals,
  request,
  url,
}: AdminBusEvent & Pick<RequestEvent, "url">) => {
  return {
    ...(await getAdminBusPage(
      request,
      locals.locale,
      url.searchParams.get("review") === "1",
    )),
    locale: locals.locale,
    copy: getCopy(locals.locale),
  };
};

async function changeVersion(
  { locals, request }: AdminBusEvent,
  action: "activate" | "delete",
) {
  const copy = getCopy(locals.locale).adminBus;
  const admin = await requireAdminPage(request, {
    requireActive: true,
    requireRecent: true,
  });
  const id = parseAdminBusVersionId(await request.formData());
  if (id === null) return failure(copy.invalidVersionId);
  const outcome = await withUserDbContext(admin.id, async (tx) => {
    const [result] = await tx.$queryRaw<
      Array<{
        outcome: "ok" | "not_found" | "enabled" | "forbidden";
      }>
    >`
      SELECT public.change_bus_schedule_version(${id}::integer, ${action}::text) AS outcome
    `;
    if (result.outcome !== "ok") return result.outcome;
    await writeAuditLog(
      {
        action:
          action === "activate"
            ? "admin_bus_version_activate"
            : "admin_bus_version_delete",
        channel: "web",
        userId: admin.id,
        requestId: locals.requestId,
        targetId: String(id),
        targetType: "bus_schedule_version",
      },
      tx,
    );
    return result.outcome;
  });
  if (outcome === "forbidden") return failure(copy.actionFailed, 403);
  if (outcome === "not_found") return failure(copy.versionNotFound, 404);
  if (outcome === "enabled") return failure(copy.cannotDeleteActiveVersion);
  await invalidateCatalogDataCaches();
  return success(action === "activate" ? copy.activated : copy.deleted);
}

export const adminBusActions = {
  activateVersion: (event: AdminBusEvent) => changeVersion(event, "activate"),
  deleteVersion: (event: AdminBusEvent) => changeVersion(event, "delete"),
  importStatic: async ({ locals, request }: AdminBusEvent) => {
    const copy = getCopy(locals.locale).adminBus;
    const admin = await requireAdminPage(request, {
      requireActive: true,
      requireRecent: true,
    });
    const form = await request.formData();
    const checksum = form.get("checksum");
    const active = form.get("active");
    if (
      typeof checksum !== "string" ||
      typeof active !== "string" ||
      !/^[a-f0-9]{64}$/.test(checksum) ||
      !/^[a-f0-9]{64}$/.test(active)
    )
      return failure(copy.reviewChanged, 409);
    let result: Awaited<ReturnType<typeof importBusStaticPayload>>;
    try {
      const payload = await loadBusStaticPayload();
      result = await importBusStaticPayload(
        payload,
        {
          userId: admin.id,
          requestId: locals.requestId,
        },
        { reviewed: { checksum, active } },
      );
      if (!result) return failure(copy.actionFailed, 403);
      await invalidateCatalogDataCaches();
    } catch (error) {
      if (error instanceof BusReviewChangedError)
        return failure(copy.reviewChanged, 409);
      logServerActionError("admin.bus.import-static.failed", error, {
        action: "import-static",
        importStage: getBusImportFailureStage(error) ?? "load-or-validate",
        requestId: locals.requestId,
        route: "/admin/bus",
      });
      return failure(copy.importFailed, 500);
    }
    return success(
      copy.importSummary
        .replace("{campuses}", String(result.campuses))
        .replace("{routes}", String(result.routes))
        .replace("{trips}", String(result.trips)),
    );
  },
};
