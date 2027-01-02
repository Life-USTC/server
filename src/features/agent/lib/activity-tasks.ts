import type { CampusPeriod } from "./timeline";

type Entry = CampusPeriod & {
  title: string;
  kind: string;
  evidence: string;
  occurrence: string;
  change: string;
};

export function isRegistration(item: Pick<Entry, "title" | "evidence">) {
  return (
    /报名|预约参加|注册参会|register|registration|sign[ -]?up/i.test(
      item.title,
    ) ||
    (!/申请|奖学金|资助|提交|征集/.test(item.title) &&
      /报名截止|报名时间|报名通道/.test(item.evidence))
  );
}

// A shared article is not enough to link unrelated applications. In a
// multi-session notice require a unique subject.
export function activityTasks<T extends Entry>(
  items: T[],
  activity: T,
  signup?: Date | null,
) {
  const sessions = items.filter((i) => i.kind === "activity");
  return items.filter((task) => {
    if (
      task.kind !== "deadline" ||
      !task.endsAt ||
      task.change === "cancelled" ||
      task.change === "resolved"
    )
      return false;
    const registration = isRegistration(task);
    if (
      !registration &&
      !/提交作品|作品提交|投稿|提交材料|材料提交|submission/i.test(task.title)
    )
      return false;
    if (
      registration &&
      activity.startsAt &&
      +task.endsAt - (task.endDay ? 86400000 : 0) > +activity.startsAt
    )
      return false;
    const named = sessions.filter(
      (s) => task.title.includes(s.title) || task.evidence.includes(s.title),
    );
    if (named.length)
      return named.length === 1 && named[0].occurrence === activity.occurrence;
    if (sessions.length !== 1) return false;
    if (
      registration &&
      signup &&
      +signup === +task.endsAt &&
      !/奖学金|资助|助学金/.test(task.title)
    )
      return true;
    const subject = task.title.replace(
      /报名|截止|时间|日期|预约参加|注册参会|提交作品|作品提交|投稿|提交材料|材料提交|[：:\s]/g,
      "",
    );
    return !subject || activity.title.includes(subject);
  });
}
