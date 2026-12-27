import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { parseInteger } from "@/lib/integers";
import {
  type CommentStageCounter,
  countCommentStageQuery,
} from "./comment-stage-analytics";
import type {
  CommentTargetReferenceInput,
  ResolvedCommentTargetReference,
} from "./comment-target-types";
import {
  invalidTarget,
  resolvedTarget,
  resolveYoungCommentTarget,
  targetNotFound,
} from "./comment-target-verify-resolution";

const courseSelect = { jwId: true, nameCn: true } as const;
const sectionSelect = {
  code: true,
  course: { select: courseSelect },
  jwId: true,
} as const;

async function sectionTeacherListTarget(
  input: CommentTargetReferenceInput,
  sectionJwId: number | null,
  counter: CommentStageCounter,
): Promise<ResolvedCommentTargetReference> {
  const directReference = input.sectionTeacherId ?? input.rawTargetId;
  if (directReference) {
    const id = parseInteger(directReference);
    if (!id) return invalidTarget("section-teacher");
    countCommentStageQuery(counter);
    const assignment = await prisma.sectionTeacher.findFirst({
      where: { id, retiredAt: null },
      select: {
        sectionId: true,
        teacherId: true,
        section: { select: sectionSelect },
        teacher: { select: { nameCn: true } },
      },
    });
    return assignment
      ? resolvedTarget({ ...input, allowDirectSectionTeacherId: true }, id, {
          sectionTeacher: assignment,
        })
      : targetNotFound("section-teacher", directReference);
  }

  const sectionId = parseInteger(input.sectionId);
  const teacherId = parseInteger(input.teacherId);
  if (!(sectionJwId || sectionId) || !teacherId)
    return invalidTarget("section-teacher");
  const where = sectionJwId
    ? { jwId: sectionJwId }
    : { id: sectionId as number };
  const reference = sectionJwId || sectionId;
  countCommentStageQuery(counter);
  const section = await prisma.section.findUnique({
    where,
    select: {
      ...sectionSelect,
      id: true,
      sectionTeachers: {
        where: { retiredAt: null, teacherId },
        select: { id: true },
      },
      teachers: {
        where: { id: teacherId },
        select: { id: true, nameCn: true },
      },
    },
  });
  if (!section) return targetNotFound("section", reference);
  const { id, code, course, jwId, sectionTeachers, teachers } = section;
  const [teacher] = teachers;
  if (!teacher) return targetNotFound("section-teacher", reference);
  const assignmentId = sectionTeachers[0]?.id ?? null;
  return {
    ok: true,
    targetType: "section-teacher",
    target: {
      empty: assignmentId === null,
      homeworkId: null,
      ...(assignmentId === null ? {} : { youngEventId: null, youngId: null }),
      sectionId: id,
      sectionTeacherId: assignmentId,
      teacherId,
      targetId: null,
      verified: true,
      whereTarget: { sectionTeacherId: assignmentId ?? -1 },
      targetMetadata: {
        sectionTeacher: {
          section: { code, course, jwId },
          sectionId: id,
          teacher,
          teacherId,
        },
      },
    },
  };
}

export async function resolveCommentListTargetReference(
  input: CommentTargetReferenceInput,
  sectionJwId: number | null,
  courseJwId: number | null,
  counter: CommentStageCounter,
): Promise<ResolvedCommentTargetReference> {
  const { targetType, rawTargetId } = input;
  switch (targetType) {
    case "section": {
      const id = parseInteger(rawTargetId);
      if (!sectionJwId && !id) return invalidTarget(targetType);
      const lookup = sectionJwId
        ? Prisma.sql`s."jwId" = ${sectionJwId}`
        : Prisma.sql`s.id = ${id}`;
      countCommentStageQuery(counter);
      const [row] = await prisma.$queryRaw<
        {
          id: number;
          code: string;
          jwId: number;
          course: { jwId: number; nameCn: string };
        }[]
      >`
        SELECT s.id, s.code, s."jwId",
               json_build_object('jwId', c."jwId", 'nameCn', c."nameCn") AS course
        FROM "Section" s
        JOIN "Course" c ON c.id = s."courseId"
        WHERE ${lookup}
      `;
      if (!row) return targetNotFound(targetType, sectionJwId ?? rawTargetId);
      const { id: sectionId, ...section } = row;
      return resolvedTarget(input, sectionId, { section });
    }
    case "course": {
      const id = parseInteger(rawTargetId);
      if (!courseJwId && !id) return invalidTarget(targetType);
      countCommentStageQuery(counter);
      const row = await prisma.course.findUnique({
        where: courseJwId ? { jwId: courseJwId } : { id: id as number },
        select: { ...courseSelect, id: true },
      });
      if (!row) return targetNotFound(targetType, courseJwId || rawTargetId);
      const { id: courseId, ...course } = row;
      return resolvedTarget(input, courseId, { course });
    }
    case "teacher": {
      const reference = input.teacherId ?? rawTargetId;
      const id = parseInteger(reference);
      if (!id) return invalidTarget(targetType);
      countCommentStageQuery(counter);
      const teacher = await prisma.teacher.findUnique({
        where: { id },
        select: { nameCn: true },
      });
      return teacher
        ? resolvedTarget(input, id, { teacher })
        : targetNotFound(targetType, reference);
    }
    case "homework": {
      const reference = input.homeworkId ?? rawTargetId;
      const id = typeof reference === "string" ? reference.trim() : "";
      if (!id) return invalidTarget(targetType);
      countCommentStageQuery(counter);
      const homework = await prisma.homework.findUnique({
        where: { id },
        select: {
          title: true,
          section: { select: { code: true, jwId: true } },
        },
      });
      return homework
        ? resolvedTarget(input, id, { homework })
        : targetNotFound(targetType, reference);
    }
    case "section-teacher":
      return sectionTeacherListTarget(input, sectionJwId, counter);
    case "young-event":
      return resolveYoungCommentTarget(input, counter);
  }
}
