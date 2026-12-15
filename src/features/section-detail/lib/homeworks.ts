import { apiClient } from "@/lib/api/client";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  homeworkAuditListResponseSchema,
  homeworkCreateResponseSchema,
  homeworkUpdateResponseSchema,
} from "@/lib/api/schemas/homeworks-response-schemas";
import type { SectionHomework } from "./section-detail-controller-types";
import type { SectionHomeworkMutationPayload } from "./section-detail-homework-form";

const homeworksPath = "/api/community/section-homeworks";

export async function loadSectionHomeworkDetail(
  homeworkId: string,
  errorMessage: string,
) {
  const { data, response } = await apiClient.GET<{
    homework: SectionHomework;
  }>(`${homeworksPath}/${homeworkId}`, {
    params: { query: { includeHistory: "false" } },
  });
  if (!response.ok || !data?.homework) throw new Error(errorMessage);
  const { section: _section, ...homework } = data.homework;
  return homework;
}

export async function loadSectionHomeworkAuditLogs(
  sectionId: number,
  signal: AbortSignal,
) {
  const { data, response } = await apiClient.GET(`${homeworksPath}/audit`, {
    params: { query: { sectionId } },
    signal,
  });
  if (!response.ok || response.redirected)
    throw new Error("Failed to load section homework records");
  return homeworkAuditListResponseSchema.parse(data).auditLogs;
}

type WriteFailure =
  | "unauthorized"
  | "account-changed"
  | "rejected"
  | "unconfirmed";

function failure(response: Response): WriteFailure {
  if (response.redirected) return "unconfirmed";
  if (response.status === 401) return "unauthorized";
  if (response.status === 409) return "account-changed";
  return response.status >= 400 && response.status < 500
    ? "rejected"
    : "unconfirmed";
}

export async function saveSectionHomework({
  homeworkId,
  sectionId,
  payload,
  signal,
  viewerId,
}: {
  sectionId: number;
  signal: AbortSignal;
  viewerId: string;
} & (
  | { homeworkId?: undefined; payload: SectionHomeworkMutationPayload }
  | { homeworkId: string; payload: Partial<SectionHomeworkMutationPayload> }
)): Promise<SectionHomework | WriteFailure> {
  const { data, response } = homeworkId
    ? await apiClient.PATCH(`${homeworksPath}/${homeworkId}`, {
        headers: viewerHeaders(viewerId),
        body: payload,
        signal,
      })
    : await apiClient.POST(homeworksPath, {
        headers: viewerHeaders(viewerId),
        body: { sectionId, ...payload },
        signal,
      });

  if (signal.aborted || response.redirected) return "unconfirmed";
  if (response.status !== (homeworkId ? 200 : 201)) return failure(response);

  const result = homeworkId
    ? homeworkUpdateResponseSchema.safeParse(data)
    : homeworkCreateResponseSchema.safeParse(data);
  if (!result.success) return "unconfirmed";
  const { section: _section, ...homework } = result.data.homework;
  if (homework.sectionId !== sectionId || !homework.id.trim())
    return "unconfirmed";
  if ("success" in result.data) {
    if (!result.data.success || homework.id !== homeworkId)
      return "unconfirmed";
  } else if (result.data.id !== homework.id) return "unconfirmed";
  return homework;
}

export async function deleteSectionHomework(
  homeworkId: string,
  viewerId: string,
  signal: AbortSignal,
): Promise<WriteFailure | null> {
  const { data, response } = await apiClient.DELETE<{ success: boolean }>(
    `${homeworksPath}/${homeworkId}`,
    { headers: viewerHeaders(viewerId), signal },
  );
  if (signal.aborted) return "unconfirmed";
  if (response.status === 200 && !response.redirected && data?.success === true)
    return null;
  return failure(response);
}
