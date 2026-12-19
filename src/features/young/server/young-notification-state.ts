import { toShanghaiDateTimeLocalValue } from "@/lib/time/shanghai-format";
import { youngSignupRestriction } from "../lib/young-event-status";

type EventState = {
  name: string;
  location: string | null;
  status: string | null;
  signupStatusCode: string | null;
  requiresSignup: boolean | null;
  sourceMissing: boolean;
  startAt: Date | null;
  endAt: Date | null;
  applyStartAt: Date | null;
  applyEndAt: Date | null;
};

export function youngEventState(event: EventState) {
  return JSON.stringify([
    event.name,
    event.location,
    event.status,
    event.signupStatusCode,
    event.sourceMissing,
    event.startAt,
    event.endAt,
    event.applyStartAt,
    event.applyEndAt,
  ]);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function youngSignupReminderExpiry(event: EventState) {
  return (
    event.applyEndAt ??
    (event.applyStartAt && new Date(event.applyStartAt.getTime() + DAY_MS))
  );
}

export function youngSignupRemindersBlocked(event: EventState, now: Date) {
  return (
    youngSignupRestriction(event) !== null ||
    (event.endAt !== null &&
      event.endAt <= now &&
      (!event.startAt || event.startAt <= event.endAt))
  );
}

export function youngReminderCandidates(
  event: EventState,
  subscription: {
    createdAt: Date;
    remindSignup: boolean;
    remindDeadline: boolean;
    remindStart: boolean;
  },
  now: Date,
) {
  if (event.sourceMissing) return [];
  const allowSignup = !youngSignupRemindersBlocked(event, now);
  const candidates = [
    {
      kind: "signup_open",
      enabled: allowSignup && subscription.remindSignup,
      at: event.applyStartAt,
      lead: 0,
      end: youngSignupReminderExpiry(event),
      label: "报名已开始 / Registration opened",
    },
    {
      kind: "signup_deadline",
      enabled: allowSignup && subscription.remindDeadline,
      at: event.applyEndAt,
      lead: DAY_MS,
      end: event.applyEndAt,
      label: "报名即将截止 / Registration closes soon",
    },
    {
      kind: "event_start",
      enabled: subscription.remindStart,
      at: event.startAt,
      lead: 60 * 60 * 1000,
      end: event.startAt,
      label: "活动即将开始 / Event starts soon",
    },
  ];
  return candidates.filter(
    (item) =>
      item.enabled &&
      item.at &&
      item.at.getTime() - item.lead <= now.getTime() &&
      item.end &&
      item.end > now &&
      (item.kind !== "signup_open" || item.at >= subscription.createdAt),
  );
}

const GENERIC_CHANGE =
  "活动信息有更新，请查看最新时间、地点和报名状态 / Event details changed; check the latest time, venue and registration status.";

const CHANGE_FIELDS = [
  { zh: "活动名称", en: "Event name", time: false },
  { zh: "地点", en: "Location", time: false },
  { zh: "活动状态已变更", en: "Event status changed" },
  { zh: "报名状态已变更", en: "Registration status changed" },
  {
    zh: "已恢复校方活动信息",
    en: "Official event details are available again",
  },
  { zh: "活动开始时间", en: "Event start", time: true },
  { zh: "活动结束时间", en: "Event end", time: true },
  { zh: "报名开始时间", en: "Registration opens", time: true },
  { zh: "报名截止时间", en: "Registration closes", time: true },
] as const;

function storedFields(value: string | null): unknown[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Notifications from an older format still get a general description.
  }
  return [];
}

function changeValue(value: unknown, time: boolean, language: "zh" | "en") {
  if (typeof value !== "string" || !value.trim()) {
    return language === "zh" ? "未提供" : "Not provided";
  }
  if (time)
    return toShanghaiDateTimeLocalValue(value).replace("T", " ") || value;
  return value.replace(/\s+/gu, " ").trim();
}

export function youngEventChangeBody(
  previous: string | null,
  current: string,
  sourceMissing: boolean,
): string {
  if (sourceMissing) {
    return "来源暂缺，请核实校方信息 / Source unavailable; check the official event page.";
  }
  const before = storedFields(previous);
  const after = storedFields(current);
  if (
    before.length !== CHANGE_FIELDS.length ||
    after.length !== CHANGE_FIELDS.length
  ) {
    return GENERIC_CHANGE;
  }
  const changes = CHANGE_FIELDS.flatMap((field, index) =>
    before[index] === after[index] ? [] : [{ field, index }],
  );
  if (changes.length === 0) return GENERIC_CHANGE;
  return (["zh", "en"] as const)
    .map((language) =>
      changes
        .map(({ field, index }) => {
          const label = field[language];
          if (!("time" in field)) return label;
          const oldValue = changeValue(before[index], field.time, language);
          const newValue = changeValue(after[index], field.time, language);
          return language === "zh"
            ? `${label}从「${oldValue}」改为「${newValue}」`
            : `${label} changed from “${oldValue}” to “${newValue}”`;
        })
        .join("\n"),
    )
    .join("\n\n");
}

// The original nine fields still form the subscription checkpoint. The
// trigger compares these extra facts on both sides of each committed change,
// so rollout never compares a nine-field snapshot to a longer one.
export type YoungProjection = {
  [K in keyof EventState]: EventState[K] extends Date | null
    ? string | null
    : EventState[K];
} & {
  isOnline: boolean | null;
  scope: string | null;
  grades: string | null;
  departments: string[];
  organizations: [string, string][];
};

function fromProjection(p: YoungProjection): EventState {
  const utc = (v: string | null) => (v ? new Date(`${v}Z`) : null);
  return {
    ...p,
    startAt: utc(p.startAt),
    endAt: utc(p.endAt),
    applyStartAt: utc(p.applyStartAt),
    applyEndAt: utc(p.applyEndAt),
  };
}

export function projectedState(p: YoungProjection) {
  return youngEventState(fromProjection(p));
}

export function projectedChange(
  previous: YoungProjection,
  current: YoungProjection,
  legacyAlreadyObserved = false,
) {
  const before = projectedState(previous);
  const state = projectedState(current);
  const details: string[][] = [];
  if (!legacyAlreadyObserved && before !== state) {
    const body = youngEventChangeBody(before, state, current.sourceMissing);
    if (current.sourceMissing) return { body, state };
    details.push(body.split("\n\n"));
  }
  if (previous.requiresSignup !== current.requiresSignup) {
    const requirement = (v: boolean | null) =>
      v == null
        ? ["待确认", "Unconfirmed"]
        : v
          ? ["需要报名", "Required"]
          : ["无需报名", "Not required"];
    const old = requirement(previous.requiresSignup),
      next = requirement(current.requiresSignup);
    details.push([
      `报名要求从「${old[0]}」改为「${next[0]}」`,
      `Registration changed from “${old[1]}” to “${next[1]}”`,
    ]);
  }
  if (previous.isOnline !== current.isOnline) {
    const mode = (v: boolean | null) =>
      v == null
        ? ["待确认", "Unconfirmed"]
        : v
          ? ["线上", "Online"]
          : ["线下", "In person"];
    const old = mode(previous.isOnline),
      next = mode(current.isOnline);
    details.push([
      `活动形式从「${old[0]}」改为「${next[0]}」`,
      `Format changed from “${old[1]}” to “${next[1]}”`,
    ]);
  }
  if (
    previous.scope !== current.scope ||
    previous.grades !== current.grades ||
    JSON.stringify(previous.departments) !== JSON.stringify(current.departments)
  ) {
    details.push([
      "报名范围已调整，请重新核实参加资格。",
      "Eligibility changed. Check the latest registration requirements.",
    ]);
  }
  if (
    JSON.stringify(previous.organizations) !==
    JSON.stringify(current.organizations)
  ) {
    details.push([
      "活动组织方、主办或承办关系已调整。",
      "The event's organizing units, hosts or sponsors changed.",
    ]);
  }
  if (!details.length) return { state, body: "" };
  const body = current.sourceMissing
    ? youngEventChangeBody(before, state, true)
    : [0, 1].map((i) => details.map((pair) => pair[i]).join("\n")).join("\n\n");
  return { state, body };
}
