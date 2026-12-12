export type SectionHomework = {
  completion: { completedAt: Date | string | null } | null;
  completionRequired?: boolean;
  description?: { content?: string | null } | null;
  descriptionPreview?: string;
  id: string;
  isMajor: boolean;
  publishedAt?: Date | string | null;
  requiresTeam: boolean;
  submissionDueAt: Date | string | null;
  submissionStartAt?: Date | string | null;
  title: string;
};

export type SectionHomeworkCopy = {
  auditTitle: string;
  completedLabel: string;
  dateTBD: string;
  loginToCreate: string;
  myStatus: string;
  noCompletionRequired: string;
  pendingLabel: string;
  showCreate: string;
  tagMajor: string;
  tagTeam: string;
  viewDetails: string;
};

export type SectionCopy = {
  cardsView: string;
  due: string;
  flags: string;
  homeworkClosed: string;
  homeworkOpen: string;
  noHomework: string;
  title: string;
};
