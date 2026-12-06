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

export async function loadSectionHomeworks<Viewer, Homework>(
  sectionId: number | string,
  errorMessage: string,
) {
  const result = await apiClient.GET<{
    data: Homework[];
    meta: { viewer: Viewer };
  }>("/api/community/section-homeworks", {
    params: { query: { pageSize: 50, sectionId } },
  });
  if (!result.response.ok || !result.data) throw new Error(errorMessage);
  return {
    homeworks: result.data.data,
    viewer: result.data.meta.viewer,
  };
}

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
) {
  const result = await apiClient.POST("/api/community/section-homeworks", {
    body: {
      sectionId,
      title: input.title,
      description: input.description,
      publishedAt: input.publishedAt || null,
      submissionStartAt: input.submissionStartAt || null,
      submissionDueAt: input.submissionDueAt || null,
      isMajor: input.isMajor,
      requiresTeam: input.requiresTeam,
    },
  });
  return result.response.ok;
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
