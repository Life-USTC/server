import type { YoungEventSummary } from "@/features/young/server/young-event-service";
import type { AppPageCopy } from "@/lib/shell/page-copy";

type Labels = AppPageCopy["youngEvents"];

// These are Young's applyStatus codes. The activity code and source list
// describe different facts, especially for activities that run for months.
const SIGNUP_OPEN = "26";
const SIGNUP_CLOSED = "28";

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

export function youngSignupRestriction(
  event: Pick<
    YoungEventSummary,
    "requiresSignup" | "signupStatusCode" | "status"
  >,
) {
  if (event.requiresSignup === false) return "signupNotRequired";
  if (
    event.signupStatusCode === SIGNUP_CLOSED ||
    event.status === "报名已结束"
  ) {
    return "signupClosed";
  }
  return null;
}

function registration(event: YoungEventSummary, now: number, ended: boolean) {
  const restriction = youngSignupRestriction(event);
  if (restriction) return restriction;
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

export function youngEventStatus(
  event: YoungEventSummary,
  now: number,
  copy: Labels,
) {
  const phase = activityPhase(event, now);
  const ended = phase === "statusClosed";
  const signup = event.sourceMissing ? null : registration(event, now, ended);
  const membership = event.isActive ? copy.statusActive : copy.statusEnded;
  const token = ended ? "ended" : phase === "activityOngoing" ? "active" : null;
  const source = event.status?.trim();
  // Keep distinct publication states such as 学时公示中 without duplicating
  // the date and registration labels or repeating an old 报名中 as a promise.
  const publication =
    source && !/报名|^(进行中|已结束)$/.test(source) ? source : null;
  return {
    phase: phase ? copy[phase] : (publication ?? membership),
    token,
    publication: phase ? publication : null,
    signup: event.sourceMissing
      ? copy.workspace.sourceMissing
      : signup && copy[signup],
    canRegister: signup === "statusOpen",
  } as const;
}
