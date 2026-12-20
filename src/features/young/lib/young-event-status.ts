import type { YoungEventSummary } from "@/features/young/server/young-event-service";
import type { AppPageCopy } from "@/lib/shell/page-copy";

type Labels = AppPageCopy["youngEvents"];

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

export function youngCreditPhase(event: YoungEventSummary) {
  if (event.sourceMissing) return null;
  const phase = creditPhases.find(({ code, text }) =>
    event.activityStatusCode
      ? event.activityStatusCode === code
      : event.status?.trim() === text,
  );
  if (!phase) return null;
  return {
    key: phase.key,
    inNotice: phase.key === "notice" || phase.key === "supplement",
  };
}

function activityPhase(event: YoungEventSummary, now: number) {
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

function registration(event: YoungEventSummary, now: number, ended: boolean) {
  if (event.sourceMissing || event.requiresSignup === false) return null;
  if (
    event.signupStatusCode === SIGNUP_CLOSED ||
    event.status?.trim() === "报名已结束"
  ) {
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
  event: YoungEventSummary,
  now: number,
  copy: Labels,
) {
  const phase = activityPhase(event, now);
  const ended = phase === "statusClosed";
  const signup = registration(event, now, ended);
  const canRegister = signup === "statusOpen";
  const source = event.status?.trim();
  function badge(
    label: string,
    token: "active" | "ended" | "open" | null = null,
  ) {
    return { label, token, canRegister };
  }

  if (event.sourceMissing) return badge(copy.workspace.sourceMissing);
  if (phase === "activityOngoing") return badge(copy[phase], "active");
  // An explicit school notice or credit decision can follow the event.
  const credit = youngCreditPhase(event);
  if ((ended || !phase) && credit) {
    return badge(
      copy.creditStatus[credit.key],
      credit.inNotice || credit.key === "pending" ? "active" : "ended",
    );
  }
  if (ended) return badge(copy.statusClosed, "ended");
  if (canRegister) return badge(copy.statusOpen, "open");
  if (signup === "signupUpcoming" || signup === "signupClosed") {
    return badge(copy[signup]);
  }
  if (phase) return badge(copy[phase]);
  // Never use an old 报名中 as evidence of current availability.
  if (source && !/报名|^(进行中|已结束)$/.test(source)) return badge(source);
  if (signup) return badge(copy[signup]);
  return badge(event.isActive ? copy.statusActive : copy.statusEnded);
}
