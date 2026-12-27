import { GraphQLError } from "graphql";
import {
  InvalidCalendarRangeError,
  listPersonalCalendarPage,
} from "@/features/calendar/server/personal-calendar-page";
import {
  listYoungNotifications,
  readYoungNotification,
} from "@/features/young/server/young-notification-service";
import {
  getYoungEventSubscription,
  getYoungOrganizerSubscription,
  listYoungEventSubscriptions,
  listYoungOrganizerSubscriptions,
  setYoungEventSubscription,
  setYoungOrganizerSubscription,
  YoungSubscriptionNotFoundError,
} from "@/features/young/server/young-subscription-service";
import { youngEventSubscriptionRequestSchema } from "@/lib/api/schemas/young-workspace-schemas";
import type { GraphqlContext } from "./context";
import { requireGraphqlMutation } from "./mutation-guard";
import {
  type GraphqlPageInput,
  graphqlPageResolvers,
  normalizeGraphqlPage,
} from "./pagination";
import { requireGraphqlWorkspaceRead } from "./workspace";

function identifier(value: string) {
  const id = value.trim();
  if (!id || id.length > 200)
    throw new GraphQLError("Invalid identifier", {
      extensions: { code: "BAD_USER_INPUT" },
    });
  return id;
}
const subscriptionReader = (context: GraphqlContext) =>
  requireGraphqlWorkspaceRead(context, "workspace.young-subscription").userId;

export const youngWorkspaceResolvers = {
  youngOrganizerSubscription(
    _parent: unknown,
    args: { organizerId: string },
    context: GraphqlContext,
  ) {
    return getYoungOrganizerSubscription(
      subscriptionReader(context),
      identifier(args.organizerId),
    );
  },
  async calendarEvents(
    _parent: unknown,
    args: { dateFrom?: string; dateTo?: string; page?: GraphqlPageInput },
    context: GraphqlContext,
  ) {
    const principal = requireGraphqlWorkspaceRead(
      context,
      "workspace.calendar",
    );
    try {
      return await listPersonalCalendarPage(principal.userId, {
        ...normalizeGraphqlPage(args.page),
        dateFrom: args.dateFrom,
        dateTo: args.dateTo,
        locale: context.locale,
      });
    } catch (error) {
      if (error instanceof InvalidCalendarRangeError)
        throw new GraphQLError(error.message, {
          extensions: { code: "BAD_USER_INPUT" },
        });
      throw error;
    }
  },
  youngEventSubscriptions(
    _parent: unknown,
    args: { page?: GraphqlPageInput },
    context: GraphqlContext,
  ) {
    return listYoungEventSubscriptions(
      subscriptionReader(context),
      normalizeGraphqlPage(args.page),
    );
  },
  youngEventSubscription(
    _parent: unknown,
    args: { youngId: string },
    context: GraphqlContext,
  ) {
    return getYoungEventSubscription(
      subscriptionReader(context),
      identifier(args.youngId),
    );
  },
  youngOrganizerSubscriptions(
    _parent: unknown,
    args: { page?: GraphqlPageInput },
    context: GraphqlContext,
  ) {
    return listYoungOrganizerSubscriptions(
      subscriptionReader(context),
      normalizeGraphqlPage(args.page),
    );
  },
  youngNotifications(
    _parent: unknown,
    args: { page?: GraphqlPageInput; unread?: boolean },
    context: GraphqlContext,
  ) {
    const { userId } = requireGraphqlWorkspaceRead(
      context,
      "workspace.young-notification",
    );
    return listYoungNotifications(userId, {
      ...normalizeGraphqlPage(args.page),
      unread: args.unread,
    });
  },
};
async function subscriptionMutation<T>(action: () => Promise<T>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof YoungSubscriptionNotFoundError)
      throw new GraphQLError(error.message, {
        extensions: { code: "NOT_FOUND" },
      });
    throw error;
  }
}
export const youngWorkspaceMutationResolvers = {
  async youngEventSubscriptionSet(
    _parent: unknown,
    args: {
      youngId: string;
      input: {
        subscribed: boolean;
        remindSignup?: boolean | null;
        remindDeadline?: boolean | null;
        remindStart?: boolean | null;
      };
    },
    context: GraphqlContext,
  ) {
    const principal = await requireGraphqlMutation(
      context,
      "workspace.young-subscription",
    );
    const input = youngEventSubscriptionRequestSchema.parse(
      Object.fromEntries(
        Object.entries(args.input).filter(([, value]) => value != null),
      ),
    );
    const { subscribed, ...settings } = input;
    return subscriptionMutation(() =>
      setYoungEventSubscription(
        principal.userId,
        identifier(args.youngId),
        subscribed,
        settings,
      ),
    );
  },
  async youngOrganizerSubscriptionSet(
    _parent: unknown,
    args: { organizerId: string; subscribed: boolean },
    context: GraphqlContext,
  ) {
    const principal = await requireGraphqlMutation(
      context,
      "workspace.young-subscription",
    );
    return subscriptionMutation(() =>
      setYoungOrganizerSubscription(
        principal.userId,
        identifier(args.organizerId),
        args.subscribed,
      ),
    );
  },
  async youngNotificationRead(
    _parent: unknown,
    args: { id: string },
    context: GraphqlContext,
  ) {
    const principal = await requireGraphqlMutation(
      context,
      "workspace.young-notification",
    );
    return readYoungNotification(principal.userId, identifier(args.id));
  },
};
export const youngWorkspacePageResolvers = {
  PersonalCalendarEventPage: graphqlPageResolvers,
  YoungEventSubscriptionPage: graphqlPageResolvers,
  YoungOrganizerSubscriptionPage: graphqlPageResolvers,
  YoungNotificationPage: graphqlPageResolvers,
};
