import type { Snippet } from "svelte";
import type { ModerationTab } from "@/features/admin/lib/moderation-display-types";
import type { SubmitFunction } from "$app/forms";
import type {
  AdminModerationComment,
  AdminModerationCommentsCopy,
} from "./admin-moderation-comment-types";

import type {
  AdminModerationDescription,
  AdminModerationDescriptionCopy,
  AdminModerationDescriptionOption,
} from "./admin-moderation-description-types";

export type AdminModerationTab = ModerationTab;

export type AdminModerationCopy = AdminModerationCommentsCopy &
  AdminModerationDescriptionCopy & {
    anonymousLabel: string;
    descriptionContentEmpty: string;
    descriptionTargetCourse: string;
    descriptionTargetSection: string;
    descriptionTargetTeacher: string;
    descriptionTargetHomework: string;
    statusActive: string;
    statusSoftbanned: string;
    statusDeleted: string;
    filterSuspended: string;
    active: string;
    cancelButton: string;
    calendarButtonLabel: string;
    close: string;
    confirmButton: string;
    defaultBanReason: string;
    deleteHomeworkAction: string;
    deleteHomeworkAuditDescription: string;
    deleteHomeworkDescription: string;
    deleteHomeworkTitle: string;
    deleteHomeworkSuccess: string;
    descriptionContent: string;
    descriptionInvalidContent: string;
    descriptionUpdateSuccess: string;
    filterAction: string;
    filterQueue: string;
    filterQueueDescription: string;
    editedAt: string;
    expiresAt: string;
    expires: string;
    guestLabel: string;
    homeworkDue: string;
    homeworkSection: string;
    homeworkStatusActive: string;
    homeworkStatusDeleted: string;
    homeworkForbidden: string;
    homeworkTiming: string;
    homeworkTitle: string;
    lifted: string;
    liftSuspensionAction: string;
    liftSuspensionSuccess: string;
    liftSuspensionConfirmAction: string;
    liftSuspensionConfirmDescription: string;
    liftSuspensionConfirmTitle: string;
    manageUser: string;
    noHomeworks: string;
    noReason: string;
    noSuspensions: string;
    notAvailable: string;
    openTarget: string;
    pageDescription: string;
    permanent: string;
    reason: string;
    refreshQueue: string;
    refreshingQueue: string;
    saving: string;
    searchAllPlaceholder: string;
    searchPlaceholder: string;
    suspendAction: string;
    suspendAuthorDescription: string;
    suspendExpires: string;
    suspendFailed: string;
    suspendSuccess: string;
    commentUpdateSuccess: string;
    suspendReason: string;
    suspending: string;
    suspensionDetails: string;
    tabsLabel: string;
    title: string;
    updateFailed: string;
    user: string;
  };

export type AdminModerationAdminCopy = {
  title: string;
};

export type AdminModerationDescriptionFilters = Record<string, string>;

export type AdminModerationHomework = {
  createdBy?: { name?: string | null; username?: string | null } | null;
  createdAt: string | Date;
  deletedAt?: string | Date | null;
  id: string;
  section: {
    code: string;
    course: { nameCn: string };
  };
  submissionDueAt?: string | Date | null;
  title: string;
};

export type AdminModerationSuspension = {
  expiresAt?: string | Date | null;
  id: string;
  liftedAt?: string | Date | null;
  reason?: string | null;
  user: {
    id: string;
    name?: string | null;
    username?: string | null;
  };
};

export type AdminModerationPageData = {
  comments: AdminModerationComment[];
  descriptions: AdminModerationDescription[];
  filters: AdminModerationDescriptionFilters;
  homeworks: AdminModerationHomework[];
  suspensions: AdminModerationSuspension[];
  tab: AdminModerationTab;
};

export type AdminModerationStatusOptions = readonly (readonly [
  string,
  string,
])[];

export type AdminModerationDurationOption = {
  label: string;
  value: string;
};

export type AdminModerationEnhancedAction = SubmitFunction;

export type AdminModerationDescriptionOptions =
  AdminModerationDescriptionOption[];

export type AdminModerationFilterKind =
  | "search"
  | "status"
  | "descriptionTarget"
  | "descriptionContent"
  | "content"
  | "author"
  | "target"
  | "createdAt"
  | "editedAt"
  | "dueAt"
  | "reason"
  | "expiresAt";
export type AdminModerationFilterControls = Snippet<
  [AdminModerationFilterKind, "mobile" | "desktop"]
>;
