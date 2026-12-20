import type { SubscriptionScopeOptions } from "./subscription-memberships";

export type ListSubscribedHomeworksOptions = SubscriptionScopeOptions & {
  locale?: string;
  completed?: boolean;
  includeDeleted?: boolean;
  includeEditors?: boolean;
  incompleteOrHasDueDate?: boolean;
  limit?: number;
  now?: Date;
  dueAtFrom?: Date;
  dueAtTo?: Date;
  requireDueDate?: boolean;
  semesterId?: number;
  shape?: "full" | "workspace";
};
