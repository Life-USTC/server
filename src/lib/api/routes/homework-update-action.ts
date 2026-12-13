import type { HomeworkAuditContext } from "@/features/homeworks/server/homework-audit";
import { updateHomework } from "@/features/homeworks/server/homework-mutations";
import { requireHomeworkItemById } from "@/features/homeworks/server/homework-read-model";
import type { AppLocale } from "@/i18n/config";
import {
  badRequest,
  forbidden,
  jsonResponse,
  notFound,
  suspensionForbidden,
} from "@/lib/api/helpers";
import { parseUpdateHomeworkInput } from "@/lib/api/routes/homework-update-input";

export async function updateHomeworkAction(
  id: string,
  userId: string,
  locale: AppLocale,
  parsedBody: Parameters<typeof parseUpdateHomeworkInput>[0],
  audit?: HomeworkAuditContext,
) {
  const parsedUpdate = parseUpdateHomeworkInput(parsedBody);
  if (parsedUpdate instanceof Response) return parsedUpdate;

  const result = await updateHomework({
    homeworkId: id,
    update: parsedUpdate,
    userId,
    audit,
  });
  if (!result.ok) {
    if (result.error === "date") return badRequest(result.message);
    if (result.error === "no_changes") return badRequest("No changes");
    if (result.error === "not_found") return notFound();
    if (result.error === "deleted") return forbidden("Homework deleted");
    if (result.error === "suspended") {
      return suspensionForbidden("reason" in result ? result.reason : null);
    }
    return forbidden();
  }

  const homework = await requireHomeworkItemById({
    homeworkId: id,
    locale,
    userId,
  });

  return jsonResponse({ success: true, homework });
}
