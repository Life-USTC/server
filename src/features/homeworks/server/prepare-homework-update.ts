import { homeworkDateError } from "@/features/homeworks/server/homework-dates";
import type { Homework } from "@/generated/prisma/client";

type HomeworkFields = Partial<
  Pick<
    Homework,
    | "title"
    | "isMajor"
    | "requiresTeam"
    | "publishedAt"
    | "submissionStartAt"
    | "submissionDueAt"
  >
>;
export type HomeworkUpdate = {
  fields: HomeworkFields;
  description?: string | null;
};

type HomeworkUpdateDates = {
  hasPublishedAt: boolean;
  hasSubmissionDueAt: boolean;
  hasSubmissionStartAt: boolean;
  publishedAt: Date | null | undefined;
  submissionDueAt: Date | null | undefined;
  submissionStartAt: Date | null | undefined;
};

export type PrepareHomeworkUpdateInput = {
  dates: HomeworkUpdateDates;
  description?: string | null;
  hasDescription: boolean;
  isMajor?: boolean | null;
  requiresTeam?: boolean | null;
  title?: string;
};

export type PrepareHomeworkUpdateResult =
  | { ok: true; update: HomeworkUpdate }
  | { ok: false; error: "date"; message: string }
  | { ok: false; error: "no_changes" };

export function prepareHomeworkUpdate(
  input: PrepareHomeworkUpdateInput,
): PrepareHomeworkUpdateResult {
  const dateError = homeworkDateError({
    publishedAt: input.dates.publishedAt,
    publishedAtProvided: input.dates.hasPublishedAt,
    submissionDueAt: input.dates.submissionDueAt,
    submissionDueAtProvided: input.dates.hasSubmissionDueAt,
    submissionStartAt: input.dates.submissionStartAt,
    submissionStartAtProvided: input.dates.hasSubmissionStartAt,
  });
  if (dateError) {
    return { ok: false, error: "date", message: dateError };
  }

  const fields: HomeworkFields = {};
  if (input.title !== undefined) fields.title = input.title;
  if (input.isMajor !== undefined) fields.isMajor = input.isMajor === true;
  if (input.requiresTeam !== undefined)
    fields.requiresTeam = input.requiresTeam === true;
  const { dates } = input;
  if (dates.hasPublishedAt) fields.publishedAt = dates.publishedAt;
  if (dates.hasSubmissionStartAt)
    fields.submissionStartAt = dates.submissionStartAt;
  if (dates.hasSubmissionDueAt) fields.submissionDueAt = dates.submissionDueAt;

  if (!input.hasDescription && Object.keys(fields).length === 0) {
    return { ok: false, error: "no_changes" };
  }
  return {
    ok: true,
    update: {
      fields,
      description: input.hasDescription
        ? (input.description ?? null)
        : undefined,
    },
  };
}
