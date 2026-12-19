import { roomCodeFromLocation } from "@/features/rooms/lib/room-code";
import {
  sectionDetailHomeworkPath,
  sectionDetailPagePath,
} from "@/features/section-detail/lib/section-detail-tab";
import type { Prisma } from "@/generated/prisma/client";
import { resolveCampusDate } from "@/lib/time/campus-date";
import {
  isCampusClock,
  toDateTimeFromHHmm,
} from "@/lib/time/date-time-from-hhmm";
import {
  addShanghaiTime,
  formatShanghaiDate,
  toShanghaiDateTimeLocalValue,
} from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";
import type { PendingChange } from "./notification-changes";

type Times = { date: string | null; start: number | null; end: number | null };
export type Place = (string | null)[] | string | null;
type Slot = Times & {
  group: number;
  week: number;
  day: number;
  first: number;
  last: number;
  place: Place;
};
type Exam = Times & {
  id: string;
  type: number | null;
  mode: string | null;
  batch: string | null;
  rooms: string[];
};
type Homework = { id: string; title: string; due: string | null };
export type SectionSnapshot = {
  retired: boolean;
  teachers: string[];
  slots: Slot[];
  exams: Exam[];
  homeworks: Homework[];
};

export type SectionLabel = {
  jwId: number;
  code: string;
  course: string;
  semester: string | null;
};
export type CampusNotice = Prisma.CampusNotificationCreateManyInput;

export function sectionTitle(section: SectionLabel) {
  return [section.course, section.code, section.semester]
    .filter(Boolean)
    .join(" · ");
}

export function placeLabel(place: Place) {
  if (!Array.isArray(place)) return place?.trim() || null;
  return (
    [...new Set(place.map((v) => v?.trim()).filter(Boolean))].join(" ") || null
  );
}

export function campusTime(date: string | null, time: number | null) {
  return toDateTimeFromHHmm(resolveCampusDate(date), time);
}

export function campusEndTime(
  start: Date,
  date: string | null,
  end: number | null,
) {
  const clock = campusTime(date, end);
  return clock && clock < start ? addShanghaiTime(clock, 1, "day") : clock;
}

// Keep the new facts from this exact revision. A later catalog lookup
// could point a client at another revision or a withdrawn exam.
function arrangement(next: Slot | Exam) {
  const startsAt = campusTime(next.date, next.start);
  const endsAt = startsAt ? campusEndTime(startsAt, next.date, next.end) : null;
  if ("rooms" in next) {
    return {
      startsAt,
      endsAt,
      location: next.rooms.join("、") || null,
      roomCode:
        next.rooms.length === 1 ? roomCodeFromLocation(next.rooms[0]) : null,
    };
  }
  return {
    startsAt,
    endsAt,
    location: placeLabel(next.place),
    // A custom place is free text, even if it looks like a room number.
    roomCode: Array.isArray(next.place)
      ? roomCodeFromLocation(next.place[2])
      : null,
  };
}

export function displayInstant(time: Date) {
  return toShanghaiDateTimeLocalValue(time).replace("T", " ");
}

function range({ date, start, end }: Times, zh: boolean) {
  const tbd = zh ? "待定" : "TBD";
  const overnight = isCampusClock(start) && isCampusClock(end) && end < start;
  const suffix = overnight ? (zh ? "（次日）" : " (+1)") : "";
  return `${date || tbd} ${isCampusClock(start) ? formatTime(start) : tbd}–${isCampusClock(end) ? formatTime(end) : tbd}${suffix}`;
}

function slotLine(s: Slot, zh: boolean) {
  const group = s.group > 0 ? (zh ? `第${s.group}组` : `Group ${s.group}`) : "";
  const week = zh
    ? `第${s.week}周 周${"日一二三四五六日"[s.day] ?? s.day} 第${s.first}–${s.last}节`
    : `Week ${s.week}, ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][s.day] ?? s.day}, periods ${s.first}–${s.last}`;
  return [
    range(s, zh),
    week,
    group,
    placeLabel(s.place) ?? (zh ? "地点待定" : "Venue TBD"),
  ]
    .filter(Boolean)
    .join(" · ");
}

function examLine(e: Exam, zh: boolean) {
  const type =
    e.batch ||
    (e.type === 1
      ? zh
        ? "期中考试"
        : "Midterm"
      : e.type === 2
        ? zh
          ? "期末考试"
          : "Final"
        : zh
          ? "考试"
          : "Exam");
  const rooms =
    e.rooms.join(zh ? "、" : ", ") || (zh ? "考场待定" : "Rooms TBD");
  return [type, range(e, zh), e.mode, rooms].filter(Boolean).join(" · ");
}

function homeworkLine(h: Homework, zh: boolean) {
  const due = h.due ? displayInstant(new Date(`${h.due}Z`)) : null;
  return [
    h.title,
    due
      ? zh
        ? `截止于 ${due}`
        : `Due ${due}`
      : zh
        ? "截止时间待定"
        : "Deadline TBD",
  ].join(" · ");
}

function comparison(oldValues: string[], newValues: string[], zh: boolean) {
  const before = zh ? "原安排" : "Previous";
  const after = zh ? "新安排" : "New";
  return [
    ...oldValues.map((v) => `${before}  ${v}`),
    ...newValues.map((v) => `${after}  ${v}`),
    !newValues.length
      ? zh
        ? "原安排已撤下，请核实最新信息。"
        : "The previous listing was removed. Check the latest details."
      : null,
  ]
    .filter(Boolean)
    .join("\n");
}

// Schedule IDs can be replaced by the importer. Show both differences as
// sets, without inventing a one-to-one pairing between changed class dates.
function difference(rows: Slot[], other: Slot[]) {
  const unchanged = new Set(other.map((s) => JSON.stringify(s)));
  return rows
    .filter((s) => !unchanged.has(JSON.stringify(s)))
    .sort(
      (a, b) =>
        (a.date ?? "").localeCompare(b.date ?? "") ||
        a.week - b.week ||
        a.day - b.day ||
        a.first - b.first,
    );
}

function byIdentity<T extends { id: string }>(previous: T[], current: T[]) {
  const before = new Map(previous.map((x) => [x.id, x]));
  const after = new Map(current.map((x) => [x.id, x]));
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
    const old = before.get(id),
      next = after.get(id);
    return JSON.stringify(old) === JSON.stringify(next)
      ? []
      : [{ id, old, next }];
  });
}

type Context = {
  change: PendingChange<SectionSnapshot>;
  section: SectionLabel;
};
type ExamMove = { old?: Exam; next?: Exam; from?: Context; to?: Context };

export function reminderKey(kind: string, id: string, at: Date) {
  return [kind, id, at.toISOString()].join(":");
}

export function sectionChanges(
  userId: string,
  changes: PendingChange<SectionSnapshot>[],
  sections: Map<string, SectionLabel>,
) {
  const result: CampusNotice[] = [];
  const covers = new Map<string, Date>();
  function cover(ctx: Context, kind: string, id: string, at: Date | null) {
    const recorded = ctx.change.recordedAt;
    const windowMs = (kind === "class_start" ? 30 : 24 * 60) * 60_000;
    if (at && at > recorded && at.getTime() - recorded.getTime() <= windowMs)
      covers.set(reminderKey(kind, id, at), recorded);
  }
  const exams = new Map<string, ExamMove>();
  function add(
    ctx: Context,
    kind: string,
    id: string,
    href: string,
    body: (zh: boolean) => string,
    next?: Slot | Exam,
  ) {
    const { change, section } = ctx;
    result.push({
      userId,
      kind,
      sourceId: id,
      cursorId: change.cursor,
      title: sectionTitle(section),
      href,
      body: body(true),
      bodyEn: body(false),
      dedupeKey: `${change.cursor}:${change.revision}:${kind}:${id}`,
      createdAt: change.recordedAt,
      ...(next && arrangement(next)),
    });
  }
  for (const change of changes) {
    const { previous, current, entity } = change;
    const section = sections.get(entity);
    if (!section) continue;
    const ctx = { change, section };
    const day = formatShanghaiDate(change.recordedAt);
    if (previous.retired !== current.retired) {
      add(
        ctx,
        "section_changed",
        entity,
        sectionDetailPagePath(section.jwId),
        (zh) =>
          current.retired
            ? zh
              ? "该教学班已停开，请核实后续安排。"
              : "This section is no longer offered. Check the latest arrangements."
            : zh
              ? "该教学班已恢复，请查看最新课表和考试。"
              : "This section is available again. Check the current schedule and exams.",
      );
      continue;
    }
    if (current.retired) continue;
    if (
      JSON.stringify(previous.teachers) !== JSON.stringify(current.teachers)
    ) {
      add(
        ctx,
        "teachers_changed",
        entity,
        sectionDetailPagePath(section.jwId, "teachers"),
        (zh) => {
          const names = (v: string[]) =>
            v.join(zh ? "、" : ", ") || (zh ? "待定" : "TBD");
          return zh
            ? `原任课教师  ${names(previous.teachers)}\n现任课教师  ${names(current.teachers)}`
            : `Previous instructors  ${names(previous.teachers)}\nCurrent instructors  ${names(current.teachers)}`;
        },
      );
    }
    const removed = difference(previous.slots, current.slots);
    const added = difference(current.slots, previous.slots);
    if ([...removed, ...added].some((s) => !s.date || s.date >= day)) {
      for (const slot of added) {
        if (
          !previous.slots.some(
            (old) => old.date === slot.date && old.start === slot.start,
          )
        )
          cover(ctx, "class_start", entity, campusTime(slot.date, slot.start));
      }
      const slot = added.length === 1 ? added[0] : undefined;
      const parallel =
        slot &&
        current.slots.some(
          (other) =>
            other !== slot &&
            other.date === slot.date &&
            other.start === slot.start,
        );
      add(
        ctx,
        "schedule_changed",
        entity,
        sectionDetailPagePath(section.jwId, "schedule"),
        (zh) =>
          comparison(
            removed.map((v) => slotLine(v, zh)),
            added.map((v) => slotLine(v, zh)),
            zh,
          ),
        parallel ? undefined : slot,
      );
    }
    // If a single transaction moves an exam between two saved sections,
    // keep the full before and after values and send one notice.
    for (const { id, old, next } of byIdentity(previous.exams, current.exams)) {
      const key = `${change.batch}:${id}`;
      const exam = exams.get(key) ?? {};
      if (old) {
        exam.old = old;
        exam.from = ctx;
      }
      if (next) {
        exam.next = next;
        exam.to = ctx;
      }
      exams.set(key, exam);
    }
    for (const { id, old, next } of byIdentity(
      previous.homeworks,
      current.homeworks,
    )) {
      if (
        [old, next].every(
          (h) => !h || (h.due && new Date(`${h.due}Z`) < change.recordedAt),
        )
      )
        continue;
      if (next?.due && old?.due !== next.due)
        cover(ctx, "homework_due", id, new Date(`${next.due}Z`));
      add(
        ctx,
        "homework_changed",
        id,
        sectionDetailHomeworkPath(
          section.jwId,
          next ? { homeworkId: id } : undefined,
        ),
        (zh) =>
          comparison(
            old ? [homeworkLine(old, zh)] : [],
            next ? [homeworkLine(next, zh)] : [],
            zh,
          ),
      );
    }
  }
  for (const { from, to, old, next } of exams.values()) {
    const ctx = to ?? from;
    const id = next?.id ?? old?.id;
    if (!ctx || !id) continue;
    const day = formatShanghaiDate(ctx.change.recordedAt);
    if ([old, next].every((e) => !e || (e.date && e.date < day))) continue;
    const moved = from && to && from !== to;
    if (next && (old?.date !== next.date || old?.start !== next.start))
      cover(ctx, "exam_start", id, campusTime(next.date, next.start));
    add(
      ctx,
      "exam_changed",
      id,
      sectionDetailPagePath(ctx.section.jwId, "exams"),
      (zh) => {
        const before = old
          ? [
              (moved ? `${sectionTitle(from.section)} · ` : "") +
                examLine(old, zh),
            ]
          : [];
        const after = next
          ? [
              (moved ? `${sectionTitle(to.section)} · ` : "") +
                examLine(next, zh),
            ]
          : [];
        return (
          comparison(before, after, zh) +
          (next
            ? zh
              ? "\n以上为本班考场，个人分配请以校方为准。"
              : "\nThese are section-wide rooms. Check your official seat assignment."
            : "")
        );
      },
      next,
    );
  }
  return { notices: result, covers };
}
