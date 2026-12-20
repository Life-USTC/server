import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import type { listWorkspaceAssignments } from "./subscription-homework-list";
import type { HomeworkSummaryItem } from "./subscription-homework-types";

export function homeworkSummaryFromRecord(
  hw: Awaited<ReturnType<typeof listWorkspaceAssignments>>[number],
): HomeworkSummaryItem {
  return {
    id: hw.id,
    completionRequired: hw.completionRequired,
    title: hw.title,
    isMajor: hw.isMajor,
    requiresTeam: hw.requiresTeam,
    publishedAt: hw.publishedAt ? toShanghaiIsoString(hw.publishedAt) : null,
    submissionStartAt: hw.submissionStartAt
      ? toShanghaiIsoString(hw.submissionStartAt)
      : null,
    submissionDueAt: hw.submissionDueAt
      ? toShanghaiIsoString(hw.submissionDueAt)
      : null,
    createdAt: toShanghaiIsoString(hw.createdAt),
    description: hw.description?.content ?? null,
    completion: hw.homeworkCompletions[0]
      ? {
          completedAt: toShanghaiIsoString(
            hw.homeworkCompletions[0].completedAt,
          ),
        }
      : null,
    section: {
      jwId: hw.section.jwId,
      code: hw.section.code,
      courseName: hw.section.course.namePrimary,
      semesterName: hw.section.semesterName,
    },
  };
}
