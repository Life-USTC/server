import {
  getHomeworkDescriptionValidationError,
  getHomeworkTitleValidationError,
} from "@/features/homeworks/lib/homework-schema";
import { dateTimeInputValue } from "@/features/homeworks/lib/homework-timestamp-defaults";
import { parseShanghaiDateTimeLocalInput } from "@/lib/time/shanghai-format";
import type {
  SectionDetailPageData,
  SectionHomework,
} from "./section-detail-controller-types";

type HomeworkCopy = SectionDetailPageData["copy"]["homeworks"];

type SectionHomeworkFormTimestamps = {
  publishedAt: string;
  submissionDueAt: string;
  submissionStartAt: string;
};

export type SectionHomeworkMutationPayload = {
  title: string;
  description: string;
  publishedAt: string | null;
  submissionStartAt: string | null;
  submissionDueAt: string | null;
  isMajor: boolean;
  requiresTeam: boolean;
};

function formCheckbox(formData: FormData, key: string) {
  return formData.get(key) === "on";
}

function validateSectionHomeworkInput(
  input: SectionHomeworkFormTimestamps & {
    description: string;
    title: string;
  },
  homeworkCopy: HomeworkCopy,
) {
  const titleError = getHomeworkTitleValidationError(input.title);
  if (titleError === "required") return homeworkCopy.titleRequired;
  if (titleError === "too_long") {
    return homeworkCopy.errorTitleTooLong;
  }
  if (getHomeworkDescriptionValidationError(input.description)) {
    return homeworkCopy.errorDescriptionTooLong;
  }
  const publishedAt = parseShanghaiDateTimeLocalInput(input.publishedAt);
  if (publishedAt === undefined) return homeworkCopy.errorInvalidPublishDate;
  const submissionStartAt = parseShanghaiDateTimeLocalInput(
    input.submissionStartAt,
  );
  if (submissionStartAt === undefined) {
    return homeworkCopy.errorInvalidSubmissionStart;
  }
  const submissionDueAt = parseShanghaiDateTimeLocalInput(
    input.submissionDueAt,
  );
  if (submissionDueAt === undefined) {
    return homeworkCopy.errorInvalidSubmissionDue;
  }
  if (
    submissionStartAt &&
    submissionDueAt &&
    submissionStartAt.getTime() > submissionDueAt.getTime()
  ) {
    return homeworkCopy.errorSubmissionRange;
  }
  return "";
}

export function sectionHomeworkPayloadFromFormData({
  formData,
  homeworkCopy,
  timestamps,
}: {
  formData: FormData;
  homeworkCopy: HomeworkCopy;
  timestamps: SectionHomeworkFormTimestamps;
}): { error: string; payload: SectionHomeworkMutationPayload | null } {
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const error = validateSectionHomeworkInput(
    {
      ...timestamps,
      description,
      title,
    },
    homeworkCopy,
  );

  if (error) {
    return { error, payload: null };
  }

  return {
    error: "",
    payload: {
      title,
      description,
      publishedAt: timestamps.publishedAt || null,
      submissionStartAt: timestamps.submissionStartAt || null,
      submissionDueAt: timestamps.submissionDueAt || null,
      isMajor: formCheckbox(formData, "isMajor"),
      requiresTeam: formCheckbox(formData, "requiresTeam"),
    },
  };
}

// Dates are displayed to the minute. Preserve any seconds and other contributors'
// changes by omitting fields the user left alone.
export function sectionHomeworkChanges(
  original: SectionHomework,
  draft: SectionHomeworkMutationPayload,
): Partial<SectionHomeworkMutationPayload> {
  const changes: Partial<SectionHomeworkMutationPayload> = {};
  if (draft.title !== original.title.trim()) changes.title = draft.title;
  const description = (original.description?.content ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (draft.description !== description)
    changes.description = draft.description;
  if (draft.isMajor !== original.isMajor) changes.isMajor = draft.isMajor;
  if (draft.requiresTeam !== original.requiresTeam)
    changes.requiresTeam = draft.requiresTeam;
  for (const field of [
    "publishedAt",
    "submissionStartAt",
    "submissionDueAt",
  ] as const) {
    if ((draft[field] ?? "") !== dateTimeInputValue(original[field]))
      changes[field] = draft[field];
  }
  return changes;
}
