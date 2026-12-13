import { apiClient } from "@/lib/api/client";

export type SectionHomeworkRequest = {
  description: string;
  isMajor: boolean;
  publishedAt: string | null;
  requiresTeam: boolean;
  submissionDueAt: string | null;
  submissionStartAt: string | null;
  title: string;
};

export type SectionHomeworkUpdateResult = "ok" | "homework-error";

export async function loadSectionHomeworkDetail<Homework, AuditLog>(
  homeworkId: number | string,
  errorMessage: string,
) {
  const result = await apiClient.GET<{
    auditLogs: AuditLog[];
    homework: Homework;
  }>(`/api/community/section-homeworks/${homeworkId}`, {
    params: { query: { includeHistory: "false" } },
  });
  if (!result.response.ok || !result.data) throw new Error(errorMessage);
  return {
    auditLogs: result.data.auditLogs,
    homework: result.data.homework,
  };
}

export async function loadSectionHomeworkAuditLogs<AuditLog>(
  sectionId: number | string,
  errorMessage: string,
) {
  const result = await apiClient.GET<{
    auditLogs: AuditLog[];
  }>("/api/community/section-homeworks/audit", {
    params: { query: { sectionId } },
  });
  if (!result.response.ok || !result.data) throw new Error(errorMessage);
  return result.data.auditLogs;
}

export async function createSectionHomework(
  sectionId: number | string,
  input: SectionHomeworkRequest,
  signal: AbortSignal,
) {
  const { data, response } = await apiClient.POST<{ id: string }>(
    "/api/community/section-homeworks",
    { body: { sectionId, ...input }, signal },
  );
  if (
    response.status === 201 &&
    !response.redirected &&
    typeof data?.id === "string" &&
    data.id.trim()
  ) {
    return "created";
  }
  if (response.status === 401) return "unauthorized";
  return response.status >= 400 && response.status < 500
    ? "rejected"
    : "unconfirmed";
}

export async function updateSectionHomework(
  homeworkId: number | string,
  input: SectionHomeworkRequest,
): Promise<SectionHomeworkUpdateResult> {
  const result = await apiClient.PATCH(
    `/api/community/section-homeworks/${homeworkId}`,
    {
      body: {
        title: input.title,
        description: input.description,
        publishedAt: input.publishedAt || null,
        submissionStartAt: input.submissionStartAt || null,
        submissionDueAt: input.submissionDueAt || null,
        isMajor: input.isMajor,
        requiresTeam: input.requiresTeam,
      },
    },
  );
  return result.response.ok ? "ok" : "homework-error";
}

export async function deleteSectionHomework(homeworkId: number | string) {
  const result = await apiClient.DELETE(
    `/api/community/section-homeworks/${homeworkId}`,
  );
  return result.response.ok;
}
