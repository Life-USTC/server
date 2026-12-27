import { selectCurrentSemesterFromList } from "@/features/catalog/lib/current-semester";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { getWeekStart } from "@/shared/lib/date-utils";

export type WorkspaceSemester = {
  id: number;
  nameCn: string | null;
  startDate: Date | null;
  endDate: Date | null;
};

export function overviewWindow(
  semesters: WorkspaceSemester[],
  now: Date,
  preview: boolean,
  semesterId?: number,
  overviewWeek?: string | null,
) {
  const current = selectCurrentSemesterFromList(semesters, now);
  const reference = shanghaiDayjs(now);
  if (preview) {
    const today = reference.startOf("day");
    const week = getWeekStart(
      overviewWeek ? shanghaiDayjs(overviewWeek) : reference,
    );
    // Legacy links can request another week. Keep today's seven-day agenda too.
    const start = today.isBefore(week) ? today : week;
    const end = (today.isAfter(week) ? today : week).add(6, "day").endOf("day");
    return {
      current,
      selected: null,
      start: start.toDate(),
      end: end.toDate(),
      dateFrom: start.toDate(),
      dateTo: end.toDate(),
    };
  }

  const selected = semesters.find((term) => term.id === semesterId) ?? current;
  const start =
    selected?.startDate && shanghaiDayjs(selected.startDate).startOf("day");
  const end = selected?.endDate && shanghaiDayjs(selected.endDate).endOf("day");
  // The calendar includes complete Sunday–Saturday weeks at both ends of the term.
  const semesterRange =
    start && end && !start.isAfter(end)
      ? {
          first: getWeekStart(start).format("YYYY-MM-DD"),
          last: getWeekStart(end).add(6, "day").format("YYYY-MM-DD"),
        }
      : undefined;
  // Keep meetings in the padded boundary weeks when viewing a different term.
  const terms = [current, selected];
  const starts = terms.flatMap((term) =>
    term?.startDate ? [term.startDate.getTime()] : [],
  );
  const ends = terms.flatMap((term) =>
    term?.endDate ? [term.endDate.getTime()] : [],
  );
  return {
    current,
    selected,
    start: start?.toDate(),
    end: end?.toDate(),
    semesterRange,
    dateFrom: starts.length
      ? new Date(Math.min(...starts))
      : reference.subtract(6, "month").toDate(),
    dateTo: ends.length
      ? new Date(Math.max(...ends))
      : reference.add(6, "month").toDate(),
  };
}
