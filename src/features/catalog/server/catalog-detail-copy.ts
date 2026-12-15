import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";

export function getCourseDetailCopy(locale: AppLocale) {
  const copy = getMessages(locale);
  return {
    comments: copy.comments,
    common: copy.common,
    course: copy.course,
    courseDetail: copy.courseDetail,
    descriptions: { ...copy.descriptions, ...copy.editor },
    metadata: copy.metadata,
  };
}

export function getTeacherDetailCopy(locale: AppLocale) {
  const copy = getMessages(locale);
  return {
    common: copy.common,
    comments: copy.comments,
    descriptions: { ...copy.descriptions, ...copy.editor },
    metadata: copy.metadata,
    teacherDetail: { ...copy.teacherDetail, ...copy.sectionCredits },
  };
}
