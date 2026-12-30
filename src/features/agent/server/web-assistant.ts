import { hash } from "node:crypto";
import { z } from "zod";
import { getOptionalTrimmedEnv } from "@/app-env";
import { listPersonalCalendarPage } from "@/features/calendar/server/personal-calendar-page";
import { createTodo, listTodoPage } from "@/features/todos/server/todo-service";
import { calendarPeriod } from "@/features/workspace/lib/campus-calendar";
import { todoDetailHref } from "@/features/workspace/lib/workspace-nav";
import { watchedCalendar } from "@/features/workspace/server/campus-watches";
import { setNoticeKeyword } from "@/features/workspace/server/notice-keywords";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import type { Prisma, UserAssistant } from "@/generated/prisma/client";
import { resolveAuthoritativeSession } from "@/lib/auth/recent-session";
import { getViewerAuthDataForUserId } from "@/lib/auth/viewer-context";
import { prisma, withUserDbContext } from "@/lib/db/prisma";
import { addCampusDays } from "@/lib/time/campus-date";
import { parseDateInput } from "@/lib/time/parse-date-input";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  formatShanghaiDate,
  formatShanghaiTimestamp,
} from "@/lib/time/shanghai-format";
import { measured } from "./accounting";
import {
  checkedAction,
  conversation,
  type PersonalData,
  question,
  type Turn,
  transcript,
} from "./conversation";
import { campusData } from "./data";

const retention = 7 * 86400000;
const confirmWindow = 10 * 60000;
const expires = () => new Date(Date.now() + retention);
const freshKey = () => crypto.randomUUID();
export class AssistantConflict extends Error {}
export class NoAccess extends Error {}

export function assistantKey() {
  if (getOptionalTrimmedEnv("WEB_AGENT_ENABLED") !== "true") return;
  return getOptionalTrimmedEnv("DEEPSEEK_API_KEY");
}

type Actor = { userId: string; headers: Headers; locale: string };
export async function checkActor(actor: Actor, allowSuspended = false) {
  const session = await resolveAuthoritativeSession(actor.headers, {
    expectedUserId: actor.userId,
  });
  if (!session.ok) throw new NoAccess();
  if (!allowSuspended) {
    const viewer = await getViewerAuthDataForUserId(actor.userId);
    if (!viewer || viewer.suspension) throw new NoAccess();
  }
}

function personalTools(userId: string, locale: string): PersonalData {
  return {
    async todos() {
      const rows = await listTodoPage({
        userId,
        filters: { completed: false },
        pagination: { page: 1, pageSize: 11 },
      });
      return rows.data.map((t) => ({
        title: t.title.slice(0, 180),
        url: todoDetailHref(t.id),
        due: t.dueAt ? formatShanghaiTimestamp(t.dueAt) : null,
      }));
    },
    async calendar(date, days) {
      const last = addCampusDays(date, days - 1);
      const [rows, watches] = await Promise.all([
        listPersonalCalendarPage(userId, {
          dateFrom: date,
          dateTo: last,
          pageSize: 11,
          page: 1,
          locale,
        }),
        watchedCalendar(userId),
      ]);
      const dayLink = (day: string) =>
        `/workspace/calendar?calendarView=day&calendarDay=${day}`;
      const events = rows.data.map((r) => ({
        title: r.title.slice(0, 180),
        type: r.type,
        at: r.hasTime ? r.at : r.at?.slice(0, 10),
        end: r.endsAt,
        location: r.location?.slice(0, 120),
        url: dayLink(r.at?.slice(0, 10) ?? date),
      }));
      const campus = watches.flatMap((r) => {
        const period = calendarPeriod(r);
        if (!period) return [];
        const first = formatShanghaiDate(period.start);
        const end = period.end
          ? formatShanghaiDate(new Date(+period.end - 1))
          : first;
        if (first > last || end < date) return [];
        return [
          {
            title: r.title.slice(0, 180),
            type: r.kind,
            at: period.allDay ? first : toShanghaiIsoString(period.start),
            end: period.end
              ? r.endDay
                ? end
                : toShanghaiIsoString(period.end)
              : null,
            location: r.locations.join(" · ").slice(0, 120),
            url: dayLink(first.localeCompare(date) < 0 ? date : first),
          },
        ];
      });
      return [...events, ...campus]
        .sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""))
        .slice(0, 11);
    },
  };
}

export function readConversation(userId: string) {
  return withUserDbContext(userId, async (tx) => {
    const row = await tx.userAssistant.findUnique({ where: { userId } });
    if (!row || +row.expiresAt <= Date.now()) return null;
    const turns = transcript.parse(row.turns);
    const last = turns.at(-1);
    return {
      threadId: row.threadId,
      stateId: row.stateId,
      personal: row.personal,
      turns,
      pending:
        last?.outcome === "pending" && last.at + confirmWindow > Date.now(),
      busy: !!row.leaseUntil && +row.leaseUntil > Date.now(),
      question: row.question,
    };
  });
}

const current = z.strictObject({ threadId: z.uuid(), stateId: z.uuid() });
export const instruction = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("start"),
    consent: z.literal("yes"),
    personal: z.literal("yes").optional(),
  }),
  z.strictObject({ action: z.literal("erase"), threadId: z.uuid() }),
  current.extend({ action: z.literal("ask"), question }),
  current.extend({ action: z.enum(["save", "dismiss"]) }),
]);
type Action = z.infer<typeof instruction>;

function sameThread(row: UserAssistant | null, input: z.infer<typeof current>) {
  if (
    !row ||
    row.threadId !== input.threadId ||
    row.stateId !== input.stateId ||
    +row.expiresAt <= Date.now() ||
    (row.leaseUntil && +row.leaseUntil > Date.now())
  )
    throw new AssistantConflict();
  return row;
}
async function confirm(
  row: UserAssistant,
  tx: Prisma.TransactionClient,
  turns: Turn[],
  save: boolean,
) {
  const last = turns.at(-1);
  if (!last?.proposal || last.outcome !== "pending" || !row.personal)
    throw new AssistantConflict();
  if (save) {
    const now = new Date();
    if (+now >= last.at + confirmWindow) throw new AssistantConflict();
    const proposal = checkedAction(last.proposal, now);
    if (proposal.type === "todo") {
      const item = await createTodo({
        userId: row.userId,
        title: proposal.title,
        dueAt: parseDateInput(proposal.due),
      });
      last.target = { label: proposal.title, href: todoDetailHref(item.id) };
    } else {
      await setNoticeKeyword(row.userId, {
        keyword: proposal.keyword,
        subscribed: true,
      });
      last.target = {
        label: proposal.keyword,
        href: "/workspace/notice-keywords",
      };
    }
  }
  last.outcome = save ? "saved" : "dismissed";
  await tx.userAssistant.update({
    where: { userId: row.userId },
    data: { stateId: freshKey(), turns, expiresAt: expires() },
  });
}

// Serialize only short state changes, never the network round trip. The
// state key, lease and thread fence retries, parallel tabs and late writes.
async function prepare(userId: string, input: Action) {
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const where = { userId };
    if (input.action === "erase") {
      await tx.userAssistant.deleteMany({
        where: { userId, threadId: input.threadId },
      });
      return;
    }
    const found = await tx.userAssistant.findUnique({ where });
    if (input.action === "start") {
      if (found && +found.expiresAt > Date.now()) throw new AssistantConflict();
      if (found) await tx.userAssistant.delete({ where });
      await tx.userAssistant.create({
        data: {
          userId,
          personal: input.personal === "yes",
          turns: [],
          threadId: freshKey(),
          stateId: freshKey(),
          expiresAt: expires(),
        },
      });
      return;
    }
    const row = sameThread(found, input);
    const turns = transcript.parse(row.turns);
    if (input.action !== "ask")
      return confirm(row, tx, turns, input.action === "save");
    const previous = turns.at(-1);
    if (previous?.outcome === "pending") {
      if (previous.at + confirmWindow > Date.now())
        throw new AssistantConflict();
      previous.outcome = "dismissed";
    }
    const runId = freshKey();
    await tx.userAssistant.update({
      where,
      data: {
        runId,
        stateId: freshKey(),
        question: input.question,
        turns,
        leaseUntil: new Date(Date.now() + 75000),
        expiresAt: expires(),
      },
    });
    return { turns, runId, personal: row.personal, question: input.question };
  });
}

export async function act(actor: Actor, input: Action, signal: AbortSignal) {
  const { userId } = actor;
  await checkActor(actor, input.action === "erase");
  const key = assistantKey();
  if (!key && (input.action === "start" || input.action === "ask"))
    throw new NoAccess();
  const task = await prepare(userId, input);
  if (!task || !key) return;
  const where = { userId, runId: task.runId };
  const guard = async () => {
    await checkActor(actor);
    const active = await withUserDbContext(userId, (tx) =>
      tx.userAssistant.count({
        where: {
          ...where,
          personal: task.personal,
          leaseUntil: { gt: new Date() },
        },
      }),
    );
    if (!active) throw new AssistantConflict();
  };
  try {
    const result = await measured(
      prisma,
      {
        id: task.runId,
        purpose: "web",
        version: 1,
        budgets: [
          { bucket: "web", limit: 500 },
          { bucket: `web:${hash("sha256", userId, "hex")}`, limit: 20 },
        ],
      },
      (meter) =>
        conversation({
          data: campusData,
          history: task.turns,
          personal: task.personal
            ? personalTools(userId, actor.locale)
            : undefined,
          locale: actor.locale,
          key,
          question: task.question,
          meter,
          guard,
          signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
        }),
    );
    await guard();
    const turns = transcript.parse([...task.turns, result].slice(-10));
    const finished = await withUserDbContext(userId, (tx) =>
      tx.userAssistant.updateMany({
        where: { ...where, leaseUntil: { gt: new Date() } },
        data: {
          turns,
          runId: null,
          question: null,
          leaseUntil: null,
          stateId: freshKey(),
          expiresAt: expires(),
        },
      }),
    );
    if (!finished.count) throw new AssistantConflict();
  } catch (e) {
    await withUserDbContext(userId, (tx) =>
      tx.userAssistant.updateMany({
        where,
        data: { runId: null, leaseUntil: null },
      }),
    );
    throw e;
  }
}
