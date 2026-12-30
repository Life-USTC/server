import { parseDateInput } from "@/lib/time/parse-date-input";

export const homeworkDates = [
  "publishedAt",
  "submissionStartAt",
  "submissionDueAt",
] as const;
export type HomeworkDates<T> = Partial<
  Record<(typeof homeworkDates)[number], T | null>
>;

export function parseHomeworkDates(input: HomeworkDates<string>) {
  const dates: HomeworkDates<Date> = {};
  for (const key of homeworkDates) {
    if (input[key] !== undefined) dates[key] = parseDateInput(input[key]);
  }
  return dates;
}

export function homeworkDateError(input: HomeworkDates<Date>) {
  if (Object.hasOwn(input, "publishedAt") && input.publishedAt === undefined)
    return "Invalid publish date";
  if (
    Object.hasOwn(input, "submissionStartAt") &&
    input.submissionStartAt === undefined
  )
    return "Invalid submission start";
  if (
    Object.hasOwn(input, "submissionDueAt") &&
    input.submissionDueAt === undefined
  )
    return "Invalid submission due";
  return submissionWindowError(input.submissionStartAt, input.submissionDueAt);
}

export function submissionWindowError(
  start: Date | null | undefined,
  due: Date | null | undefined,
) {
  return start && due && start > due
    ? "Submission start must be before due"
    : "";
}
