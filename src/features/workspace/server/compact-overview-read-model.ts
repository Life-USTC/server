import { readTodoPageInSnapshot } from "@/features/todos/server/todo-summary-read-model";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withRuntimeUserSnapshot } from "@/lib/db/runtime-database-snapshot";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import {
  type WorkspaceOverviewStage,
  writeWorkspaceOverviewStageAnalytics,
} from "@/lib/metrics/analytics-engine";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { parseRequiredDateInput } from "@/lib/time/date-time-from-hhmm";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import {
  localizeOverviewSamples,
  readWorkspaceAgenda,
} from "./compact-overview-subscription-bundle";

const DEFAULT_OVERVIEW_LIMIT = 3;
const DEFAULT_HOMEWORK_WINDOW_DAYS = 7;

async function runOverviewStage<T>(
  stage: WorkspaceOverviewStage,
  work: () => Promise<T>,
) {
  const startMs = monotonicNowMs();
  let status: "error" | "success" = "error";
  try {
    const result = await runCloudflareTraceSpan(
      `workspace.overview.${stage}`,
      {},
      work,
    );
    status = "success";
    return result;
  } finally {
    writeWorkspaceOverviewStageAnalytics({
      ioObservedDurationMs: elapsedMs(startMs),
      stage,
      status,
    });
  }
}

export async function getCompactOverview(
  userId: string,
  {
    atTime = new Date(),
    homeworkWindowDays = DEFAULT_HOMEWORK_WINDOW_DAYS,
    includeSamples = true,
    limit = DEFAULT_OVERVIEW_LIMIT,
    locale = DEFAULT_LOCALE,
  }: {
    atTime?: Date;
    homeworkWindowDays?: number;
    /** When false, skip sample list queries (GraphQL counts-only). REST/MCP keep samples. */
    includeSamples?: boolean;
    limit?: number;
    locale?: AppLocale;
  } = {},
) {
  const todayStart = parseRequiredDateInput(formatShanghaiDate(atTime));
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const homeworkWindowEnd = shanghaiDayjs(atTime)
    .add(homeworkWindowDays, "day")
    .toDate();

  const take = includeSamples ? limit : 0;
  const { agenda, todoBundle } = await withRuntimeUserSnapshot(
    userId,
    async (connection) => {
      const agenda = await runOverviewStage("agenda", () =>
        readWorkspaceAgenda(connection, atTime, homeworkWindowEnd, take),
      );
      const todoBundle = await runOverviewStage("todo_summary", () =>
        readTodoPageInSnapshot(connection, {
          filters: { completed: false },
          now: atTime,
          dueThrough: homeworkWindowEnd,
          take,
        }),
      );
      return { agenda, todoBundle };
    },
  );

  const overviewReads = localizeOverviewSamples(agenda, locale);
  const { counts, todos, dueTodosCount, dueTodos } = todoBundle;

  return {
    user: {
      userId,
      name: agenda.name,
      image: agenda.image,
      isAdmin: agenda.is_admin,
    },
    anchor: {
      atTime,
      todayStart,
      tomorrowStart,
      homeworkWindowDays,
      homeworkWindowEnd,
      limit,
    },
    counts: {
      todos: counts,
      pendingHomeworks: agenda.pending_count,
      dueSoonHomeworks: agenda.due_count,
      todaySchedules: agenda.schedule_count,
      upcomingExams: agenda.exam_count,
    },
    schedules: {
      total: agenda.schedule_count,
      items: overviewReads.schedules,
    },
    todos: {
      counts,
      items: todos,
    },
    dueTodos: {
      total: dueTodosCount,
      items: dueTodos,
    },
    homeworks: {
      total: agenda.due_count,
      items: overviewReads.dueSoonHomeworks,
    },
    exams: {
      total: agenda.exam_count,
      items: overviewReads.upcomingExams,
    },
  };
}
