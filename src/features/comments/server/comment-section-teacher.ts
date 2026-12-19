import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

export async function lockCommentAssignment(
  tx: Prisma.TransactionClient,
  sectionId: number,
  teacherId: number,
) {
  const rows = await tx.$queryRaw<Array<{ sectionId: number }>>`
    SELECT "sectionId" FROM public.lock_comment_section_assignment(
      ${sectionId}::integer, ${teacherId}::integer
    )
  `;
  return rows.length > 0;
}

export async function findSectionTeacherId(
  sectionId: number,
  teacherId: number,
) {
  const sectionTeacher = await prisma.sectionTeacher.findUnique({
    where: {
      sectionId_teacherId: {
        sectionId,
        teacherId,
      },
    },
    select: { id: true, retiredAt: true },
  });

  return sectionTeacher && sectionTeacher.retiredAt === null
    ? sectionTeacher.id
    : null;
}

export async function findSectionTeacherTarget(
  sectionId: number,
  teacherId: number,
) {
  const sectionTeacherId = await findSectionTeacherId(sectionId, teacherId);
  if (sectionTeacherId) {
    return { exists: true, id: sectionTeacherId } as const;
  }

  const section = await prisma.section.findFirst({
    where: {
      id: sectionId,
      teachers: {
        some: { id: teacherId },
      },
    },
    select: { id: true },
  });

  if (!section) {
    return { exists: false, id: null } as const;
  }

  return { exists: true, id: null } as const;
}
