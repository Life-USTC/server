import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { withUserDbContext } from "@/lib/db/prisma";

export type HomeworkCompletionErrorCode = "not_found" | "deleted";

export type HomeworkCompletionResult =
  | {
      success: true;
      homeworkId: string;
      completed: boolean;
      completedAt: Date | null;
    }
  | {
      success: false;
      homeworkId: string;
      completed: boolean;
      error: {
        code: HomeworkCompletionErrorCode;
        message: string;
      };
    };

export async function setHomeworkCompletion(input: {
  completed: boolean;
  homeworkId: string;
  userId: string;
}): Promise<HomeworkCompletionResult> {
  const { results } = await setHomeworkCompletions({
    items: [{ homeworkId: input.homeworkId, completed: input.completed }],
    userId: input.userId,
  });
  return results[0];
}

type CompletionRow = {
  homeworkId: string;
  completed: boolean;
  completedAt: Date | null;
  errorCode: HomeworkCompletionErrorCode | null;
};

export async function setHomeworkCompletions(input: {
  items: Array<{ completed: boolean; homeworkId: string }>;
  userId: string;
}) {
  const rows = await withUserDbContext(
    input.userId,
    (tx) =>
      tx.$queryRaw<CompletionRow[]>`
      SELECT homework_id AS "homeworkId", completed, completed_at AS "completedAt",
             error_code AS "errorCode"
      FROM public.set_homework_completions(${JSON.stringify(input.items)}::jsonb)
      ORDER BY position_no
    `,
  );
  const results = rows.map<HomeworkCompletionResult>(
    ({ homeworkId, completed, completedAt, errorCode }) =>
      errorCode
        ? {
            success: false,
            homeworkId,
            completed,
            error: {
              code: errorCode,
              message:
                errorCode === "deleted"
                  ? "Homework is deleted"
                  : "Homework not found",
            },
          }
        : { success: true, homeworkId, completed, completedAt },
  );
  if (results.some((item) => item.success)) {
    scheduleInvalidateUserCalendarExportCache(input.userId);
  }
  return { results };
}
