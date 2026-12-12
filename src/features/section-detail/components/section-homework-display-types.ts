import type {
  HomeworkFormCopy,
  HomeworkTagCopy,
  HomeworkTimestampCopy,
} from "@/features/homeworks/components/homework-form-types";

export type SectionHomeworkDateValue = Date | string | null | undefined;

export type SectionHomeworkCopy = HomeworkFormCopy &
  HomeworkTagCopy &
  HomeworkTimestampCopy & {
    [key: string]: string;
    auditEmpty: string;
    auditMeta: string;
    auditTitle: string;
    cancel: string;
    completedLabel: string;
    commentsTitle: string;
    deleteAction: string;
    deleteDescription: string;
    deleteTitle: string;
    descriptionEmpty: string;
    editAction: string;
    helperSemesterStart: string;
    markComplete: string;
    markIncomplete: string;
    moreDetails: string;
    noCompletionRequired: string;
    pendingLabel: string;
    relativeTime: string;
    saveChanges: string;
    saving: string;
    statusLabel: string;
  };

export type SectionHomeworkSectionCopy = {
  close?: string;
};

export type SectionHomeworkDisplay = {
  completion: { completedAt: Date | string | null } | null;
  completionRequired?: boolean;
  description?: {
    content?: string | null;
    renderedHtml?: string;
  } | null;
  id: string;
  isMajor: boolean;
  publishedAt?: SectionHomeworkDateValue;
  requiresTeam: boolean;
  submissionDueAt: Date | string | null;
  submissionStartAt?: SectionHomeworkDateValue;
  title: string;
};

export type SectionHomeworkAction = (
  homework: SectionHomeworkDisplay,
) => void | Promise<void>;

export type SectionHomeworkSemesterDate = (
  boundary: "start" | "end",
) => SectionHomeworkDateValue;

export type SectionHomeworkMarkdownCopy = {
  markdownGuide: string;
  previewEmpty: string;
  tabPreview: string;
  tabWrite: string;
};

export type SectionHomeworkSubmitHandler = (
  event: SubmitEvent,
) => void | Promise<void>;
