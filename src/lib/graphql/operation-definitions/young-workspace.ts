import { pageSelection } from "./fragments";
import { fieldQuery, mutation } from "./helpers";

export const youngWorkspaceOperationDefinitions = [
  fieldQuery("workspace", {
    id: "workspace.young_event_subscription.list.v1",
    title: "List saved Young activities",
    description:
      "List activities you saved directly and their reminder settings.",
    operationName: "YoungEventSubscriptions",
    field: "youngEventSubscriptions",
    variables: { page: "PageInput" },
    selection: pageSelection(/* GraphQL */ `
      youngId createdAt remindSignup remindDeadline remindStart event { youngId name startAt endAt }
    `),
    scope: "workspace.young-subscription:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.young_event_subscription.get.v1",
    title: "Check a saved Young activity",
    description:
      "Check whether an activity is saved and read its reminder settings.",
    operationName: "YoungEventSubscription",
    field: "youngEventSubscription",
    variables: { youngId: "String!" },
    selection: "youngId subscribed remindSignup remindDeadline remindStart",
    scope: "workspace.young-subscription:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.young_organizer_subscription.list.v1",
    title: "List saved Young organizers",
    description: "List the organizers you saved for activity updates.",
    operationName: "YoungOrganizerSubscriptions",
    field: "youngOrganizerSubscriptions",
    variables: { page: "PageInput" },
    selection: pageSelection("organizerId createdAt organizer { id name }"),
    scope: "workspace.young-subscription:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.young_organizer_subscription.get.v1",
    title: "Check a saved Young organizer",
    description: "Check whether an organizer is in your favorites.",
    operationName: "YoungOrganizerSubscription",
    field: "youngOrganizerSubscription",
    variables: { organizerId: "ID!" },
    selection: "organizerId subscribed",
    scope: "workspace.young-subscription:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.young_notification.list.v1",
    title: "youngNotifications",
    description: "Personal Young workspace capability: youngNotifications",
    operationName: "YoungNotifications",
    field: "youngNotifications",
    variables: { unread: "Boolean", page: "PageInput" },
    selection: pageSelection(
      "id youngId organizerId kind title body createdAt readAt expiresAt",
    ),
    scope: "workspace.young-notification:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.calendar.events.list.v1",
    title: "calendarEvents",
    description: "Personal Young workspace capability: calendarEvents",
    operationName: "CalendarEvents",
    field: "calendarEvents",
    variables: { dateFrom: "String", dateTo: "String", page: "PageInput" },
    selection: pageSelection("id type at endsAt title location url youngId"),
    scope: "workspace.calendar:read",
  }),
  mutation({
    id: "workspace.young_event_subscription.set.v1",
    title: "Save or remove a Young activity",
    description:
      "Saving adds a timed activity to your personal calendar and enables reminders by default. Omitted settings preserve existing choices. Registration is separate.",
    document: `mutation YoungEventSubscriptionSet($youngId: String!, $input: YoungEventSubscriptionInput!) { youngEventSubscriptionSet(youngId: $youngId, input: $input) { youngId subscribed remindSignup remindDeadline remindStart } }`,
    scopes: ["workspace.young-subscription:write"],
    destructive: false,
    openWorld: false,
  }),
  mutation({
    id: "workspace.young_organizer_subscription.set.v1",
    title: "Save or remove a Young organizer",
    description:
      "Saving an organizer enables updates. Save individual activities to add them to your calendar.",
    document: `mutation YoungOrganizerSubscriptionSet($organizerId: ID!, $subscribed: Boolean!) { youngOrganizerSubscriptionSet(organizerId: $organizerId, subscribed: $subscribed) { organizerId subscribed } }`,
    scopes: ["workspace.young-subscription:write"],
    destructive: false,
    openWorld: false,
  }),
  mutation({
    id: "workspace.young_notification.read.v1",
    title: "youngNotificationRead",
    description: "Personal Young workspace capability: youngNotificationRead",
    document: `mutation YoungNotificationRead($id: ID!) { youngNotificationRead(id: $id) { id success } }`,
    scopes: ["workspace.young-notification:write"],
    destructive: false,
    openWorld: false,
  }),
];
