import type { Snippet } from "svelte";
import type {
  HomeworkDateValue,
  HomeworkDeadlineState,
  HomeworkDetailModel,
} from "@/features/homeworks/lib/homework-presentation";

export type HomeworkDetailCopy = {
  completedLabel: string;
  noCompletionRequired: string;
  commentsTitle: string;
  descriptionLabel: string;
  descriptionEmpty: string;
  markComplete: string;
  markIncomplete: string;
  moreDetails: string;
  pendingLabel: string;
  publishedAt: string;
  relativeTime: string;
  saving: string;
  statusLabel: string;
  submissionDue: string;
  submissionStart: string;
  tagMajor: string;
  tagTeam: string;
};

export type HomeworkDetailDateFormatter = (value: HomeworkDateValue) => string;

export type HomeworkDetailRelativeFormatter = (
  value: HomeworkDateValue,
  referenceDate: HomeworkDateValue,
) => string;

export type HomeworkDetailToggle = () => void | Promise<void>;

export type HomeworkDetailActionsSnippet = Snippet;

export type HomeworkDetailProps = {
  completionSaving?: boolean;
  contextActions?: HomeworkDetailActionsSnippet;
  additionalContent?: HomeworkDetailActionsSnippet;
  contextHref?: string | null;
  contextLabel?: string | null;
  copy: HomeworkDetailCopy;
  dateFallback: string;
  deadlineState?: (value: HomeworkDateValue) => HomeworkDeadlineState;
  eventLabel: string;
  editing?: boolean;
  editingContent?: HomeworkDetailActionsSnippet;
  fmtDate: HomeworkDetailDateFormatter;
  homework: HomeworkDetailModel | null;
  onClose: () => void;
  onToggleCompletion?: HomeworkDetailToggle;
  permalinkBaseHref?: string | null;
  relativeEtaLabel: HomeworkDetailRelativeFormatter;
  showContextActions?: boolean;
  showCompletion?: boolean;
  showPersonalStatus?: boolean;
  referenceDate?: HomeworkDateValue;
};
