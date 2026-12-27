import type { CommentTargetLookupRecord } from "./comment-read-model";
import type {
  CommentTargetMetadataSource,
  CommentTargetType,
  ResolvedCommentTarget,
} from "./comment-utils";

function publicCommentTargetMetadataPayload(
  source: CommentTargetMetadataSource | null | undefined,
) {
  const course = source?.course ?? source?.section?.course ?? null;

  return {
    courseJwId: course?.jwId ?? null,
    courseName: course?.nameCn ?? null,
    homeworkSectionCode: source?.homework?.section?.code ?? null,
    homeworkSectionJwId: source?.homework?.section?.jwId ?? null,
    homeworkTitle: source?.homework?.title ?? null,
    sectionCode: source?.section?.code ?? null,
    sectionJwId: source?.section?.jwId ?? null,
    sectionTeacherCourseJwId:
      source?.sectionTeacher?.section?.course?.jwId ?? null,
    sectionTeacherCourseName:
      source?.sectionTeacher?.section?.course?.nameCn ?? null,
    sectionTeacherSectionCode: source?.sectionTeacher?.section?.code ?? null,
    sectionTeacherSectionId: source?.sectionTeacher?.sectionId ?? null,
    sectionTeacherSectionJwId: source?.sectionTeacher?.section?.jwId ?? null,
    sectionTeacherTeacherId: source?.sectionTeacher?.teacherId ?? null,
    sectionTeacherTeacherName: source?.sectionTeacher?.teacher?.nameCn ?? null,
    teacherName: source?.teacher?.nameCn ?? null,
    youngEventName: source?.youngEvent?.name ?? null,
    youngId: source?.youngEvent?.youngId ?? null,
  };
}

export function commentListTargetPayload(
  targetType: CommentTargetType,
  target: ResolvedCommentTarget,
) {
  return {
    type: targetType,
    targetId: target.targetId,
    sectionId: target.sectionId,
    teacherId: target.teacherId,
    sectionTeacherId: target.sectionTeacherId,
    homeworkId: target.homeworkId,
    youngEventId: target.youngEventId ?? null,
    courseId:
      typeof target.whereTarget.courseId === "number"
        ? target.whereTarget.courseId
        : null,
    ...publicCommentTargetMetadataPayload(target.targetMetadata),
  };
}

export function commentThreadTargetPayload(comment: CommentTargetLookupRecord) {
  return {
    sectionId: comment.sectionId ?? null,
    courseId: comment.courseId ?? null,
    teacherId: comment.teacherId ?? null,
    sectionTeacherId: comment.sectionTeacherId ?? null,
    homeworkId: comment.homework?.id ?? null,
    youngEventId: comment.youngEventId ?? null,
    ...publicCommentTargetMetadataPayload(comment),
  };
}
