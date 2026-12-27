import type * as z from "zod";
import { createHomeworkForSection } from "@/features/homeworks/server/homework-create";
import {
  homeworkDateError,
  parseHomeworkDateInput,
} from "@/features/homeworks/server/homework-dates";
import {
  deleteHomework,
  updateHomework,
} from "@/features/homeworks/server/homework-mutations";
import { requireHomeworkItemById } from "@/features/homeworks/server/homework-read-model";
import { prepareHomeworkUpdate } from "@/features/homeworks/server/prepare-homework-update";
import {
  badRequest,
  createdJsonResponse,
  forbidden,
  handleRouteError,
  jsonResponse,
  notFound,
  parseInteger,
  parseResourceIdParam,
  parseRouteJsonBody,
  suspensionForbidden,
} from "@/lib/api/helpers";
import { getRequestLocale } from "@/lib/api/routes/request-locale";
import {
  homeworkCreateRequestSchema,
  homeworkUpdateRequestSchema,
} from "@/lib/api/schemas/request-academic-mutation-schemas";
import { attributionFromApiPrincipal } from "@/lib/audit/principal-attribution";
import { getAuditRequestMetadata } from "@/lib/audit/write-audit-log";
import { type ApiPrincipal, requireExpectedViewer } from "@/lib/auth/api-auth";

type IdParams = { id: string };

function requireHomeworkWriter(request: Request) {
  return requireExpectedViewer(request, {
    bearerScope: { feature: "community.section-homework", action: "write" },
  });
}

function homeworkAudit(request: Request, principal: ApiPrincipal) {
  return {
    ...attributionFromApiPrincipal(principal),
    requestId: getAuditRequestMetadata(request).requestId,
  };
}

function parseCreateHomeworkInput(
  parsedBody: z.output<typeof homeworkCreateRequestSchema>,
) {
  const sectionId =
    parsedBody.sectionId == null ? null : parseInteger(parsedBody.sectionId);
  const sectionJwId =
    parsedBody.sectionJwId == null
      ? null
      : parseInteger(parsedBody.sectionJwId);

  if (
    (parsedBody.sectionId != null && !sectionId) ||
    (parsedBody.sectionJwId != null && !sectionJwId) ||
    (!sectionId && !sectionJwId)
  ) {
    return badRequest("Invalid section");
  }

  const publishedAt = parseHomeworkDateInput(parsedBody.publishedAt);
  const submissionStartAt = parseHomeworkDateInput(
    parsedBody.submissionStartAt,
  );
  const submissionDueAt = parseHomeworkDateInput(parsedBody.submissionDueAt);

  const dateError = homeworkDateError({
    publishedAt,
    submissionDueAt,
    submissionStartAt,
  });
  if (dateError) return badRequest(dateError);

  return {
    description: (parsedBody.description ?? "").trim(),
    isMajor: parsedBody.isMajor === true,
    publishedAt,
    requiresTeam: parsedBody.requiresTeam === true,
    sectionId,
    sectionJwId,
    submissionDueAt,
    submissionStartAt,
    title: parsedBody.title,
  };
}

function parseUpdateHomeworkInput(
  parsedBody: z.output<typeof homeworkUpdateRequestSchema>,
) {
  const hasDescription = Object.hasOwn(parsedBody, "description");
  const hasPublishedAt = Object.hasOwn(parsedBody, "publishedAt");
  const hasSubmissionStartAt = Object.hasOwn(parsedBody, "submissionStartAt");
  const hasSubmissionDueAt = Object.hasOwn(parsedBody, "submissionDueAt");

  const prepared = prepareHomeworkUpdate({
    dates: {
      hasPublishedAt,
      hasSubmissionDueAt,
      hasSubmissionStartAt,
      publishedAt: hasPublishedAt
        ? parseHomeworkDateInput(parsedBody.publishedAt)
        : undefined,
      submissionDueAt: hasSubmissionDueAt
        ? parseHomeworkDateInput(parsedBody.submissionDueAt)
        : undefined,
      submissionStartAt: hasSubmissionStartAt
        ? parseHomeworkDateInput(parsedBody.submissionStartAt)
        : undefined,
    },
    description: parsedBody.description,
    hasDescription,
    isMajor: parsedBody.isMajor,
    requiresTeam: parsedBody.requiresTeam,
    title: parsedBody.title,
  });

  if (!prepared.ok) {
    return badRequest(
      prepared.error === "no_changes" ? "No changes" : prepared.message,
    );
  }

  return prepared.update;
}

export async function postHomeworkRoute(request: Request) {
  const auth = await requireHomeworkWriter(request);
  if (auth instanceof Response) return auth;
  const { userId } = auth;
  const audit = homeworkAudit(request, auth);

  const parsedBody = await parseRouteJsonBody(
    request,
    homeworkCreateRequestSchema,
    "Invalid homework request",
  );
  if (parsedBody instanceof Response) return parsedBody;

  const homeworkInput = parseCreateHomeworkInput(parsedBody);
  if (homeworkInput instanceof Response) return homeworkInput;

  try {
    const result = await createHomeworkForSection(userId, homeworkInput, audit);
    if (!result.ok) {
      if (result.error === "mismatch") return badRequest("Invalid section");
      if (result.error === "not_found") return notFound("Section not found");
      if (result.error === "suspended") {
        return suspensionForbidden("reason" in result ? result.reason : null);
      }
      return forbidden();
    }

    const homework = result.homework;
    const homeworkItem = await requireHomeworkItemById({
      homeworkId: homework.id,
      locale: getRequestLocale(request),
      userId,
    });
    return createdJsonResponse(
      { id: homework.id, homework: homeworkItem },
      `/api/community/section-homeworks/${encodeURIComponent(homework.id)}`,
    );
  } catch (error) {
    return handleRouteError("Failed to create homework", error);
  }
}

export async function patchHomeworkRoute(request: Request, params: IdParams) {
  const id = parseResourceIdParam(params, "homework");
  if (id instanceof Response) return id;

  const auth = await requireHomeworkWriter(request);
  if (auth instanceof Response) return auth;
  const { userId } = auth;
  const audit = homeworkAudit(request, auth);

  const parsedBody = await parseRouteJsonBody(
    request,
    homeworkUpdateRequestSchema,
    "Invalid homework update",
  );
  if (parsedBody instanceof Response) return parsedBody;

  try {
    const locale = getRequestLocale(request);
    const update = parseUpdateHomeworkInput(parsedBody);
    if (update instanceof Response) return update;
    const result = await updateHomework({
      homeworkId: id,
      update,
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
  } catch (error) {
    return handleRouteError("Failed to update homework", error);
  }
}

export async function deleteHomeworkRoute(request: Request, params: IdParams) {
  const id = parseResourceIdParam(params, "homework");
  if (id instanceof Response) return id;
  const auth = await requireHomeworkWriter(request);
  if (auth instanceof Response) return auth;
  const { userId } = auth;

  try {
    const result = await deleteHomework({
      audit: homeworkAudit(request, auth),
      homeworkId: id,
      userId,
    });
    if (result.ok) return jsonResponse({ success: true });
    if (result.error === "not_found") return notFound();
    return result.error === "suspended"
      ? suspensionForbidden("reason" in result ? result.reason : null)
      : forbidden();
  } catch (error) {
    return handleRouteError("Failed to delete homework", error);
  }
}
