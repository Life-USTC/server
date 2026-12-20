import type dayjs from "dayjs";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type { HomeworkWithSection } from "./workspace-types";

export const computeHomeworkBuckets = (
  incompleteHomeworks: HomeworkWithSection[],
  todayStart: dayjs.Dayjs,
) => {
  const incompleteWithDueAt = incompleteHomeworks.flatMap((homework) =>
    homework.submissionDueAt
      ? [{ homework, due: shanghaiDayjs(homework.submissionDueAt) }]
      : [],
  );
  const dueToday = incompleteWithDueAt
    .filter(({ due }) => due.isSame(todayStart, "day"))
    .map(({ homework }) => homework);
  const dueSoonStart = todayStart.add(1, "day");
  const dueSoonEnd = todayStart.add(4, "day");
  const dueWithin3Days = incompleteWithDueAt
    .filter(
      ({ due }) => !due.isBefore(dueSoonStart) && due.isBefore(dueSoonEnd),
    )
    .map(({ homework }) => homework);

  return { incompleteHomeworks, dueToday, dueWithin3Days };
};
