import { catalogLocalizedDisplayName } from "@/features/catalog/lib/catalog-list-display";
import { commentTargetPermalinkBaseHref } from "@/features/comments/lib/comment-panel-links";
import type { CommentTargetOption } from "@/features/comments/lib/comment-ui";
import { homeworkCapabilities } from "@/features/homeworks/lib/homework-capabilities";
import { formatMessage } from "@/shared/lib/format-message";
import type {
  HomeworkViewer,
  SectionDetailPageData,
  SectionHomework,
} from "./section-detail-controller-types";

type SectionDetailCopy = SectionDetailPageData["copy"];
type SectionDetailSection = SectionDetailPageData["section"];

export function buildSectionDetailCommentTargets(
  copy: SectionDetailCopy,
  section: SectionDetailSection,
  locale: SectionDetailPageData["locale"],
): CommentTargetOption[] {
  return [
    {
      key: "section",
      label: copy.sectionDetail.sectionComments,
      permalinkBaseHref: commentTargetPermalinkBaseHref({
        sectionJwId: section.jwId,
        type: "section",
      }),
      targetId: section.id,
      type: "section" as const,
    },
    {
      key: "course",
      label: copy.sectionDetail.courseComments,
      permalinkBaseHref: commentTargetPermalinkBaseHref({
        courseJwId: section.course.jwId,
        type: "course",
      }),
      targetId: section.course.id,
      type: "course" as const,
    },
    ...section.teachers.map((teacher) => {
      const name = catalogLocalizedDisplayName(teacher, locale);
      return {
        key: `section-teacher:${teacher.id}`,
        label: name
          ? formatMessage(copy.sectionDetail.teacherComments, { name })
          : copy.comments.tabSectionTeacher,
        permalinkBaseHref: commentTargetPermalinkBaseHref({
          sectionJwId: section.jwId,
          type: "section-teacher",
        }),
        sectionId: section.id,
        teacherId: Number(teacher.id),
        type: "section-teacher" as const,
      };
    }),
  ];
}

export function buildSectionPeriodDetailRows(
  sectionCopy: SectionDetailCopy["sectionDetail"],
  section: SectionDetailSection,
): Array<[string, number]> {
  return [
    [sectionCopy.theoryPeriods, section.theoryPeriods],
    [sectionCopy.practicePeriods, section.practicePeriods],
    [sectionCopy.experimentPeriods, section.experimentPeriods],
    [sectionCopy.machinePeriods, section.machinePeriods],
    [sectionCopy.designPeriods, section.designPeriods],
    [sectionCopy.testPeriods, section.testPeriods],
  ].filter(
    (row): row is [string, number] => typeof row[1] === "number" && row[1] > 0,
  );
}

export function canWriteSectionHomework(viewer: HomeworkViewer) {
  return homeworkCapabilities(viewer).canWriteShared;
}

export function canManageSectionHomework(
  viewer: HomeworkViewer,
  homework: SectionHomework | null,
) {
  return (
    canWriteSectionHomework(viewer) &&
    Boolean(homework && homework.createdById === viewer.userId)
  );
}

export function sectionHomeworkStatus(
  homework: SectionHomework,
  homeworkCopy: SectionDetailCopy["homeworks"],
) {
  return homework.completion
    ? homeworkCopy.completedLabel
    : homeworkCopy.pendingLabel;
}
