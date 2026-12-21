import {
  sectionDetailHomeworkPath,
  sectionDetailPagePath,
} from "@/features/section-detail/lib/section-detail-tab";
import type { Prisma } from "@/generated/prisma/client";
import { campusReminderInputs as reminderInputs } from "@/generated/prisma/sql/campusReminderInputs";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";
import { todoDetailHref } from "../lib/workspace-nav";
import {
  type CampusNotice,
  campusEndTime,
  displayInstant,
  placeLabel,
  reminderKey,
  type SectionLabel,
  sectionTitle,
} from "./section-notification-state";

type Candidate = {
  kind: "class_start" | "exam_start" | "homework_due" | "todo_due";
  id: string;
  key: string;
  section: string | null;
  title: string | null;
  date: string | null;
  end: number | null;
  startsAt: Date;
  place: string | null;
  roomCode: string | null;
};

export type SavedSection = SectionLabel & { entity: string; cursor: string };

// Either side of the FULL JOIN can be absent. Narrow each independently.
type ReminderRow = reminderInputs.Result;

function hasSection(row: ReminderRow): row is ReminderRow & SavedSection {
  if (row.entity === null) return false;
  const { cursor, jwId, code, course } = row;
  if (cursor === null || jwId === null || code === null || course === null)
    throw new Error("Incomplete saved section");
  return true;
}

function hasCandidate(row: ReminderRow): row is ReminderRow & Candidate {
  const { kind, id, key, startsAt } = row;
  if (kind === null) return false;
  if (
    (kind !== "class_start" &&
      kind !== "exam_start" &&
      kind !== "homework_due" &&
      kind !== "todo_due") ||
    id === null ||
    key === null ||
    startsAt === null
  )
    throw new Error("Invalid campus reminder candidate");
  return true;
}

// Keep sections without a countdown (they can still have changes) and
// standalone tasks without a section. Read both from the same snapshot.
export async function campusReminderInputs(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
) {
  const rows = await tx.$queryRawTyped(reminderInputs(userId, now));
  const sections = new Map<string, SavedSection>();
  const candidates: Candidate[] = [];
  for (const row of rows) {
    if (hasSection(row)) sections.set(row.entity, row);
    if (hasCandidate(row)) candidates.push(row);
  }
  return { sections, candidates };
}

export function campusReminders(
  userId: string,
  now: Date,
  sections: Map<string, SavedSection>,
  covers: Map<string, Date>,
  rows: Candidate[],
) {
  const notices = new Map<string, CampusNotice>();
  for (const row of rows) {
    const start = row.startsAt;
    const section = row.section ? sections.get(row.section) : null;
    if (!section && row.kind !== "todo_due") continue;
    const dedupeKey = reminderKey(row.kind, row.key, start);
    const common = {
      userId,
      dedupeKey,
      kind: row.kind,
      sourceId: row.id,
      cursorId: section?.cursor ?? null,
      startsAt: start,
      expiresAt: start,
      createdAt: now,
      coveredAt: covers.get(dedupeKey) ?? null,
    };
    if (row.kind === "homework_due" || row.kind === "todo_due") {
      notices.set(dedupeKey, {
        ...common,
        title: row.title ?? "",
        body: [
          section && sectionTitle(section),
          `截止于 ${displayInstant(start)}`,
        ]
          .filter(Boolean)
          .join("\n"),
        bodyEn: [
          section && sectionTitle(section),
          `Due ${displayInstant(start)}`,
        ]
          .filter(Boolean)
          .join("\n"),
        href: section
          ? sectionDetailHomeworkPath(section.jwId, { homeworkId: row.id })
          : todoDetailHref(row.id),
      });
    } else if (section) {
      const exam = row.kind === "exam_start";
      const end = campusEndTime(start, row.date, row.end);
      const time =
        displayInstant(start) +
        (end
          ? `–${formatShanghaiDate(end) !== row.date ? displayInstant(end) : formatTime(row.end)}`
          : "");
      const previous = notices.get(dedupeKey);
      // Parallel groups can meet at the same time. Don't imply a personal
      // assignment (or attach a single map) when more than one room is listed.
      const location = placeLabel([
        previous?.location ?? null,
        row.place,
        row.roomCode,
      ]);
      const roomCode =
        previous && previous.roomCode !== row.roomCode ? null : row.roomCode;
      notices.set(dedupeKey, {
        ...common,
        title: sectionTitle(section),
        location,
        roomCode,
        endsAt: end,
        body: `${time} · ${location ?? "地点待定"}${exam ? "\n以上为本班考场，个人分配请以校方为准。" : ""}`,
        bodyEn: `${time} · ${location ?? "Venue TBD"}${exam ? "\nCheck your official seat assignment." : ""}`,
        href: sectionDetailPagePath(section.jwId, exam ? "exams" : "schedule"),
      });
    }
  }
  return [...notices.values()];
}
