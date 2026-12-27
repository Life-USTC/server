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

const webSection = Prisma.sql`jsonb_build_object(
  ${sectionFields}, 'course', jsonb_build_object('nameCn', c."nameCn")
)`;
const webActor = Prisma.sql`jsonb_build_object('id', u.id, 'name', u.name, 'username', u.username)`;

function targetFields(kind: "description" | "comment", web: boolean) {
  // A comment on a homework links to its section without the course details.
  const nestedSection = web
    ? Prisma.sql`jsonb_build_object('jwId', sec."jwId")`
    : kind === "description"
      ? section
      : Prisma.sql`jsonb_build_object(${sectionFields})`;
  return Prisma.sql`
    CASE WHEN item."sectionId" IS NOT NULL THEN ${web ? webSection : section} END AS section,
    CASE WHEN item."courseId" IS NOT NULL THEN ${course} END AS course,
    CASE WHEN item."teacherId" IS NOT NULL THEN jsonb_build_object('id', t.id, 'nameCn', t."nameCn") END AS teacher,
    CASE WHEN h.id IS NOT NULL THEN jsonb_build_object('id', h.id, 'title', h.title, 'section', ${nestedSection}) END AS homework
  `;
}

// p contains only the ID and ordering keys. The response fields, including
// large bodies, are fetched for the selected IDs in the same statement.
export const commentProjection = (web: boolean) => ({
  fields: Prisma.sql`
    item.id, item.body, item.status::text, item."isAnonymous", item."authorName",
    item."createdAt", item."moderationNote", item."userId",
    ${targetFields("comment", web)},
    ${
      web
        ? Prisma.empty
        : Prisma.sql`
      item.visibility::text, item."updatedAt", item."deletedAt", item."moderatedAt",
      item."moderatedById", item."parentId", item."rootId", item."sectionId",
      item."courseId", item."teacherId", item."homeworkId", item."sectionTeacherId", item."youngEventId",
      CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id', e.id, 'name', e.name, 'youngId', e."youngId") END AS "youngEvent",
    `
    }
    CASE WHEN st.id IS NOT NULL THEN jsonb_build_object(
      'section', ${web ? webSection : section}, 'teacher', jsonb_build_object('nameCn', t."nameCn")
    ) END AS "sectionTeacher",
    CASE WHEN u.id IS NOT NULL THEN
      ${web ? webActor : Prisma.sql`jsonb_build_object('name', u.name)`}
    END AS "user"
  `,
  joins: Prisma.sql`
    LEFT JOIN "Comment" item ON item.id = p.id
    ${targetJoins("comment")}
    LEFT JOIN "User" u ON u.id = item."userId"
    ${web ? Prisma.empty : Prisma.sql`LEFT JOIN "YoungEvent" e ON e.id = item."youngEventId"`}
  `,
});

export const descriptionProjection = (web: boolean) => ({
  fields: Prisma.sql`
    item.id, item.content, item."updatedAt", item."lastEditedAt",
    ${
      web
        ? Prisma.empty
        : Prisma.sql`
      item."createdAt", item."lastEditedById", item."sectionId", item."courseId",
      item."teacherId", item."homeworkId",
    `
    }
    ${targetFields("description", web)},
    ${web ? Prisma.sql`CASE WHEN u.id IS NOT NULL THEN ${webActor} END` : editorSql(Prisma.sql`item."lastEditedById"`)}
      AS "lastEditedBy"
  `,
  joins: Prisma.sql`
    LEFT JOIN "Description" item ON item.id = p.id
    ${targetJoins("description")}
    ${web ? Prisma.sql`LEFT JOIN "User" u ON u.id = item."lastEditedById"` : Prisma.empty}
  `,
});

export const homeworkProjection = (web: boolean) => ({
  fields: Prisma.sql`
    ${web ? Prisma.sql`h.id, h.title, h."deletedAt", h."createdAt", h."submissionDueAt"` : homeworkColumns},
    ${web ? section : homeworkSection} AS section,
    ${
      web
        ? Prisma.sql`
      CASE WHEN u.id IS NOT NULL THEN ${webActor} END AS "createdBy",
      CASE WHEN deleted.id IS NOT NULL THEN
        jsonb_build_object('id', deleted.id, 'name', deleted.name, 'username', deleted.username)
      END AS "deletedBy"
    `
        : Prisma.sql`
      ${editorSql(Prisma.sql`h."createdById"`)} AS "createdBy",
      ${editorSql(Prisma.sql`h."updatedById"`)} AS "updatedBy",
      ${editorSql(Prisma.sql`h."deletedById"`)} AS "deletedBy"
    `
    }
  `,
  joins: Prisma.sql`
    LEFT JOIN "Homework" h ON h.id = p.id
    LEFT JOIN "Section" sec ON sec.id = h."sectionId"
    LEFT JOIN "Course" c ON c.id = sec."courseId"
    ${
      web
        ? Prisma.sql`
      LEFT JOIN "User" u ON u.id = h."createdById"
      LEFT JOIN "User" deleted ON deleted.id = h."deletedById"
    `
        : Prisma.empty
    }
  `,
});
