import type { YoungWebEventDetail } from "@/features/young/server/young-event-service";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";
import { youngCreditPhase } from "./young-event-status";

export function youngEventTimeline(
  event: YoungWebEventDetail,
  copy: AppPageCopy["youngEvents"],
) {
  const labels = copy.timeline;
  const times = new Map<number, string[]>();
  function add(timestamp: string | null, label: string) {
    if (!timestamp) return;
    const at = Date.parse(timestamp);
    if (Number.isFinite(at)) times.set(at, [...(times.get(at) ?? []), label]);
  }

  if (event.requiresSignup !== false) {
    add(event.applyStartAt, labels.signupStart);
    add(event.applyEndAt, copy.signupDeadline);
  }
  add(event.startAt, labels.eventStart);
  add(event.endAt, labels.eventEnd);
  add(event.noticeEndAt, labels.noticeEnd);

  const steps = [...times]
    .sort(([a], [b]) => a - b)
    .map(([at, labels]) => {
      const date = new Date(at);
      const day = formatShanghaiDate(date);
      return {
        at,
        labels,
        year: day.slice(0, 4),
        day: day.slice(5),
        time: formatShanghaiTime(date),
      };
    });
  const years = new Set(steps.map((step) => step.year));
  const credit = youngCreditPhase(event);
  let undatedNotice: "current" | "past" | "unknown" | null = null;
  if (!event.noticeEndAt) {
    if (credit) undatedNotice = credit.inNotice ? "current" : "past";
    else if ((event.hours ?? 0) > 0) undatedNotice = "unknown";
  }
  return {
    steps,
    year: years.size === 1 ? steps[0].year : null,
    undatedNotice,
    count: steps.length + Number(undatedNotice != null),
  };
}

// Give each distinct instant room for its label, then interpolate within
// the surrounding interval. The ends of the line extend beyond known dates.
export function youngNowPosition(
  timeline: ReturnType<typeof youngEventTimeline>,
  now: number,
) {
  const { steps, count } = timeline;
  const next = steps.findIndex((step) => step.at >= now);
  if (next < 0) {
    if (timeline.undatedNotice === "current") return (count - 0.5) / count;
    if (timeline.undatedNotice === "unknown") return steps.length / count;
    return 1;
  }
  const until = steps[next].at;
  if (now === until) return (next + 0.5) / count;
  if (next === 0) return 0;
  const from = steps[next - 1].at;
  return (next - 0.5 + (now - from) / (until - from)) / count;
}
