import { error, json } from "@sveltejs/kit";
import type { LessonRow } from "@/features/campus-map/lesson-schema";
import { classroomRoomNames } from "@/features/campus-map/server/classroom-rooms";
import { prisma } from "@/lib/db/prisma";
import type { RequestHandler } from "./$types";

function time(n: number) {
  return String(n)
    .padStart(4, "0")
    .replace(/(\d{2})(\d{2})/, "$1:$2");
}
export const GET: RequestHandler = async ({ url }) => {
  const date = url.searchParams.get("date") ?? "";
  const day = new Date(date + "T00:00:00Z");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== date
  )
    error(400);
  const names = classroomRoomNames(url.searchParams.get("building") ?? "");
  if (!names.length) error(400);
  const rows = await prisma.schedule.findMany({
    where: {
      date: day,
      section: { retiredAt: null },
      room: {
        virtual: false,
        OR: [{ code: { in: names } }, { nameCn: { in: names } }],
      },
    },
    orderBy: [{ startTime: "asc" }, { id: "asc" }],
    select: {
      id: true,
      startTime: true,
      endTime: true,
      room: { select: { nameCn: true, code: true } },
      section: {
        select: {
          jwId: true,
          code: true,
          course: { select: { nameCn: true, nameEn: true } },
        },
      },
    },
  });
  return json(
    rows.map((r): LessonRow => {
      const row: LessonRow = [
        r.room?.code ?? null,
        time(r.startTime),
        time(r.endTime),
        r.section.course.nameCn,
        r.section.code,
        r.section.jwId,
        r.id,
        r.room?.nameCn ?? null,
      ];
      if (r.section.course.nameEn) row[8] = r.section.course.nameEn;
      return row;
    }),
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
};
