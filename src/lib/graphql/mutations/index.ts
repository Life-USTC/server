import {
  savedItemRequirement,
  setSavedItem,
} from "@/features/saved-items/server/saved-items";
import { savedTarget } from "@/features/saved-items/server/schema";
import {
  personalInboxAccess,
  readWorkspaceNotification,
} from "@/features/workspace/server/workspace-notification-service";
import { requireGraphqlScope } from "../auth";
import type { GraphqlContext } from "../context";
import { badMutationInput, mutationNotFound } from "../mutation-errors";
import { requireGraphqlMutation } from "../mutation-guard";
import {
  commentReactionTypeResolver,
  commentTargetTypeResolver,
  commentVisibilityResolver,
  requireMutationId,
} from "../mutation-input";
import { busMutationResolvers } from "./bus";
import { commentMutationResolvers } from "./comments";
import {
  descriptionMutationResolvers,
  descriptionTargetTypeResolver,
} from "./descriptions";
import { homeworkMutationResolvers } from "./homeworks";
import { linkMutationResolvers } from "./links";
import { reminderMutationResolvers } from "./reminders";
import { batchMutationErrorCodeResolver } from "./shared";
import {
  sectionSubscriptionBatchActionResolver,
  subscriptionMutationResolvers,
} from "./subscriptions";
import { todoMutationResolvers } from "./todos";
import { uploadMutationResolvers } from "./uploads";

export const graphqlMutationResolvers = {
  BatchMutationErrorCode: batchMutationErrorCodeResolver,
  CommentVisibility: commentVisibilityResolver,
  CommentReactionType: commentReactionTypeResolver,
  CommentTargetType: commentTargetTypeResolver,
  DescriptionTargetType: descriptionTargetTypeResolver,
  SectionSubscriptionBatchAction: sectionSubscriptionBatchActionResolver,
  Mutation: {
    async workspaceNotificationRead(
      _parent: unknown,
      args: { id: string },
      context: GraphqlContext,
    ) {
      const principal = await requireGraphqlMutation(
        context,
        "workspace.notification",
      );
      return readWorkspaceNotification(
        principal.userId,
        requireMutationId(args.id, "notification id"),
        personalInboxAccess(principal),
      );
    },
    async savedItemSet(
      _root: unknown,
      { saved, ...args }: { type: string; id: string; saved: boolean },
      context: GraphqlContext,
    ) {
      const { userId } = await requireGraphqlMutation(
        context,
        "workspace.saved-item",
      );
      const target = savedTarget.safeParse(args);
      if (!target.success) badMutationInput("Invalid saved item target");
      requireGraphqlScope(
        context.principal,
        savedItemRequirement(target.data.type, "write"),
      );
      const state = await setSavedItem(userId, target.data, saved);
      if (!state) mutationNotFound("Saved item target not found");
      return state;
    },
    ...reminderMutationResolvers,
    ...todoMutationResolvers,
    ...homeworkMutationResolvers,
    ...subscriptionMutationResolvers,
    ...linkMutationResolvers,
    ...busMutationResolvers,
    ...descriptionMutationResolvers,
    ...commentMutationResolvers,
    ...uploadMutationResolvers,
  },
};
