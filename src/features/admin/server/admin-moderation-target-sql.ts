import { editorSql } from "@/features/homeworks/server/homework-details";
import { homeworkColumns } from "@/features/homeworks/server/homework-viewer-query";
import { Prisma } from "@/generated/prisma/client";

// A description or comment has exactly one target. Follow that path to its
// section, course or teacher without multiplying rows or leaking extra fields.
export function targetJoins(kind: "description" | "comment") {
  const comment = kind === "comment";
  const sectionId = comment
    ? Prisma.sql`COALESCE(item."sectionId", h."sectionId", st."sectionId")`
    : Prisma.sql`COALESCE(item."sectionId", h."sectionId")`;
  const teacherId = comment
    ? Prisma.sql`COALESCE(item."teacherId", st."teacherId")`
    : Prisma.sql`item."teacherId"`;
  return Prisma.sql`
    LEFT JOIN "Homework" h ON h.id = item."homeworkId"
    ${comment ? Prisma.sql`LEFT JOIN "SectionTeacher" st ON st.id = item."sectionTeacherId"` : Prisma.empty}
    LEFT JOIN "Section" sec ON sec.id = ${sectionId}
    LEFT JOIN "Course" c ON c.id = COALESCE(item."courseId", sec."courseId")
    LEFT JOIN "Teacher" t ON t.id = ${teacherId}
  `;
}

const course = Prisma.sql`jsonb_build_object('jwId', c."jwId", 'code', c.code, 'nameCn', c."nameCn")`;
const sectionFields = Prisma.sql`'jwId', sec."jwId", 'code', sec.code`;
const section = Prisma.sql`jsonb_build_object(${sectionFields}, 'course', ${course})`;

const homeworkSection = Prisma.sql`jsonb_build_object('id', sec.id, ${sectionFields}, 'course', ${course})`;

function targetFields(kind: "description" | "comment") {
  // A comment on a homework links to its section without the course details.
  const nestedSection =
    kind === "description"
      ? section
      : Prisma.sql`jsonb_build_object(${sectionFields})`;
  return Prisma.sql`
    CASE WHEN item."sectionId" IS NOT NULL THEN ${section} END AS section,
    CASE WHEN item."courseId" IS NOT NULL THEN ${course} END AS course,
    CASE WHEN item."teacherId" IS NOT NULL THEN jsonb_build_object('id', t.id, 'nameCn', t."nameCn") END AS teacher,
    CASE WHEN h.id IS NOT NULL THEN jsonb_build_object('id', h.id, 'title', h.title, 'section', ${nestedSection}) END AS homework
  `;
}

// p contains only the ID and ordering keys. The response fields, including
// large bodies, are fetched for the selected IDs in the same statement.
export const commentProjection = {
  fields: Prisma.sql`
    item.id, item.body, item.visibility::text, item.status::text, item."isAnonymous", item."authorName",
    item."createdAt", item."updatedAt", item."deletedAt", item."moderatedAt", item."moderationNote",
    item."userId", item."moderatedById", item."parentId", item."rootId", item."sectionId",
    item."courseId", item."teacherId", item."homeworkId", item."sectionTeacherId", item."youngEventId",
    ${targetFields("comment")},
    CASE WHEN st.id IS NOT NULL THEN jsonb_build_object(
      'section', ${section}, 'teacher', jsonb_build_object('nameCn', t."nameCn")
    ) END AS "sectionTeacher",
    CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id', e.id, 'name', e.name, 'youngId', e."youngId") END AS "youngEvent",
    CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('name', u.name) END AS "user"
  `,
  joins: Prisma.sql`
    LEFT JOIN "Comment" item ON item.id = p.id
    ${targetJoins("comment")}
    LEFT JOIN "User" u ON u.id = item."userId"
    LEFT JOIN "YoungEvent" e ON e.id = item."youngEventId"
  `,
};

export const descriptionProjection = {
  fields: Prisma.sql`
    item.id, item.content, item."createdAt", item."updatedAt", item."lastEditedAt",
    item."lastEditedById", item."sectionId", item."courseId", item."teacherId", item."homeworkId",
    ${targetFields("description")},
    ${editorSql(Prisma.sql`item."lastEditedById"`)} AS "lastEditedBy"
  `,
  joins: Prisma.sql`
    LEFT JOIN "Description" item ON item.id = p.id
    ${targetJoins("description")}
  `,
};

export const homeworkProjection = {
  fields: Prisma.sql`
    ${homeworkColumns}, ${homeworkSection} AS section,
    ${editorSql(Prisma.sql`h."createdById"`)} AS "createdBy",
    ${editorSql(Prisma.sql`h."updatedById"`)} AS "updatedBy",
    ${editorSql(Prisma.sql`h."deletedById"`)} AS "deletedBy"
  `,
  joins: Prisma.sql`
    LEFT JOIN "Homework" h ON h.id = p.id
    LEFT JOIN "Section" sec ON sec.id = h."sectionId"
    LEFT JOIN "Course" c ON c.id = sec."courseId"
  `,
};
