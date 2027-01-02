import type { YoungEventSummary } from "@/features/young/server/young-event-service";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { youngSeriesWithoutSignupWindow } from "./young-event-category";

type Labels = AppPageCopy["youngEvents"];

export type YoungEventStatusFacts = Pick<
  YoungEventSummary,
  | "startAt"
  | "endAt"
  | "applyStartAt"
  | "applyEndAt"
  | "isActive"
  | "requiresSignup"
  | "status"
  | "activityStatusCode"
  | "signupStatusCode"
  | "sourceMissing"
> & { category?: string | null; noticeEndAt?: string | null };

// The list cache and the on-screen clock need to expire at the same boundary.
export function nextYoungEventChange(
  event: YoungEventStatusFacts,
  now: number,
) {
  let next = Infinity;
  for (const timestamp of [
    event.startAt,
    event.endAt,
    event.applyStartAt,
    event.applyEndAt,
    event.noticeEndAt,
  ]) {
    if (!timestamp) continue;
    const time = Date.parse(timestamp);
    if (time > now) next = Math.min(next, time);
  }
  return next;
}

// A complete label is unambiguous: 未开始 must not include 报名未开始.
// Shorter text can still find multiple labels, including upstream fallbacks.
export function youngStatusMatcher(text: string, copy: Labels) {
  const term = text.trim().toLowerCase();
  const beforeEnd = [
    copy.activityOngoing,
    copy.activityUpcoming,
    copy.statusOpen,
    copy.signupUpcoming,
    copy.signupClosed,
    copy.signupUnconfirmed,
    copy.statusActive,
    copy.statusEnded,
  ];
  const exact = [
    ...beforeEnd,
    copy.workspace.sourceMissing,
    copy.statusClosed,
    ...Object.values(copy.creditStatus),
  ].some((label) => label.toLowerCase() === term);
  function matches(label: string) {
    const value = label.toLowerCase();
    return exact ? value === term : value.includes(term);
  }
  return {
    matches,
    beforeEnd: beforeEnd.some(matches),
    credit: creditPhases.filter(
      ({ key }) =>
        matches(copy.creditStatus[key]) ||
        (isNotice(key) && matches(copy.creditStatus.closed)),
    ),
  };
}

// These are Young's applyStatus codes. The activity code and source list
// describe different facts, especially for activities that run for months.
const SIGNUP_OPEN = "26";
const SIGNUP_CLOSED = "28";

// Young can supply just the item status text on older records.
const creditPhases = [
  { code: "30", text: "学时公示中", key: "notice" },
  { code: "31", text: "追加学时公示", key: "supplement" },
  { code: "32", text: "公示已结束", key: "closed" },
  { code: "33", text: "学时申请中", key: "pending" },
  { code: "34", text: "学时审核通过", key: "approved" },
  { code: "35", text: "学时驳回", key: "rejected" },
] as const;

function isNotice(key: (typeof creditPhases)[number]["key"]) {
  return key === "notice" || key === "supplement";
}

export function youngCreditPhase(
  event: Pick<
    YoungEventStatusFacts,
    "status" | "activityStatusCode" | "sourceMissing"
  >,
) {
  if (event.sourceMissing) return null;
  const phase = creditPhases.find(({ code, text }) =>
    event.activityStatusCode
      ? event.activityStatusCode === code
      : event.status?.trim() === text,
  );
  if (!phase) return null;
  return {
    key: phase.key,
    inNotice: isNotice(phase.key),
  };
}

function activityPhase(event: YoungEventStatusFacts, now: number) {
  const start = Date.parse(event.startAt ?? "");
  const end = Date.parse(event.endAt ?? "");
  if (start > end) return null;
  if (now >= end) return "statusClosed";
  if (now < start) return "activityUpcoming";
  // A past start without a recorded end cannot establish an ongoing event.
  return Number.isFinite(start) && Number.isFinite(end)
    ? "activityOngoing"
    : null;
}

export function registrationClosed(event: {
  signupStatusCode?: string | null;
  status?: string | null;
}) {
  return (
    event.signupStatusCode === SIGNUP_CLOSED ||
    event.status?.trim() === "报名已结束"
  );
}

function registration(
  event: YoungEventStatusFacts,
  now: number,
  ended: boolean,
) {
  if (event.sourceMissing || event.requiresSignup === false) return null;
  if (youngSeriesWithoutSignupWindow(event)) return null;
  if (registrationClosed(event)) {
    return "signupClosed";
  }
  if (
    event.requiresSignup == null &&
    !event.signupStatusCode &&
    !event.applyStartAt &&
    !event.applyEndAt
  ) {
    return null;
  }
  const opens = Date.parse(event.applyStartAt ?? "");
  const closes = Date.parse(event.applyEndAt ?? "");
  if (ended || now >= closes) return "signupClosed";
  if (now < opens && opens < closes) return "signupUpcoming";
  if (
    event.isActive &&
    event.requiresSignup &&
    event.signupStatusCode === SIGNUP_OPEN &&
    opens <= now &&
    now < closes
  ) {
    return "statusOpen";
  }
  return "signupUnconfirmed";
}

// A live activity can still accept registrations. The badge follows the
// activity once it starts, while the official action follows registration.
export function youngEventStatus(
  event: YoungEventStatusFacts,
  now: number,
  copy: Labels,
) {
  const phase = activityPhase(event, now);
  const ended = phase === "statusClosed";
  const signup = registration(event, now, ended);
  const credit = ended || !phase ? youngCreditPhase(event) : null;
  const canRegister = !credit && signup === "statusOpen";
  const source = event.status?.trim();
  function badge(
    label: string,
    token: "active" | "ended" | "open" | null = null,
    next: { label: string; at: string } | null = null,
  ) {
    // Sessions can be compared without opening each individual timeline.
    const milestone =
      canRegister && event.applyEndAt
        ? { label: copy.signupDeadline, at: event.applyEndAt }
        : next;
    const signupLabel =
      event.sourceMissing || ended || credit
        ? null
        : signup
          ? copy[signup]
          : event.requiresSignup === false
            ? copy.signupNotRequired
            : null;
    return { label, token, canRegister, milestone, signupLabel };
  }

  if (event.sourceMissing) return badge(copy.workspace.sourceMissing);
  if (phase === "activityOngoing") return badge(copy[phase], "active");
  // An explicit school notice or credit decision can follow the event.
  if (credit) {
    if (
      credit.inNotice &&
      event.noticeEndAt &&
      now >= Date.parse(event.noticeEndAt)
    ) {
      return badge(copy.creditStatus.closed, "ended");
    }
    return badge(
      copy.creditStatus[credit.key],
      credit.inNotice || credit.key === "pending" ? "active" : "ended",
      credit.inNotice && event.noticeEndAt
        ? { label: copy.timeline.noticeEnd, at: event.noticeEndAt }
        : null,
    );
  }
  if (ended) return badge(copy.statusClosed, "ended");
  if (canRegister) return badge(copy.statusOpen, "open");
  if (signup === "signupUpcoming" && event.applyStartAt)
    return badge(copy[signup], null, {
      label: copy.timeline.signupStart,
      at: event.applyStartAt,
    });
  if (signup === "signupClosed") return badge(copy[signup]);
  if (phase) return badge(copy[phase]);
  // Never use an old 报名中 as evidence of current availability.
  if (source && !/报名|^(进行中|已结束)$/.test(source)) return badge(source);
  if (signup) return badge(copy[signup]);
  return badge(event.isActive ? copy.statusActive : copy.statusEnded);
}
