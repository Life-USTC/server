import type { PersistedGraphqlOperationDefinition } from "../operation-types";
import { accountGraphqlOperationDefinitions } from "./account";
import { catalogGraphqlOperationDefinitions } from "./catalog";
import { communityGraphqlOperationDefinitions } from "./community";
import { workspaceGraphqlOperationDefinitions } from "./workspace";
import { youngWorkspaceOperationDefinitions } from "./young-workspace";

const byId = new Map<string, PersistedGraphqlOperationDefinition>(
  [
    ...catalogGraphqlOperationDefinitions,
    ...accountGraphqlOperationDefinitions,
    ...communityGraphqlOperationDefinitions,
    ...workspaceGraphqlOperationDefinitions,
    ...youngWorkspaceOperationDefinitions,
  ].map((op) => [op.id, op]),
);

const REGISTRY_ORDER = [
  "workspace.young_event_subscription.list.v1",
  "workspace.young_event_subscription.get.v1",
  "workspace.young_organizer_subscription.list.v1",
  "workspace.young_organizer_subscription.get.v1",
  "workspace.weather_reminders.get.v1",
  "workspace.weather_reminders.set.v1",
  "workspace.notification_preferences.get.v1",
  "workspace.notification_preference.set.v1",
  "workspace.saved_item.list.v1",
  "workspace.saved_item.get.v1",
  "workspace.saved_item.set.v1",
  "workspace.notice_keyword.list.v1",
  "workspace.notice_keyword.set.v1",
  "workspace.reminder.list.v1",
  "workspace.reminder.create.v1",
  "workspace.reminder.update.v1",
  "workspace.reminder.delete.v1",
  "workspace.notification.list.v1",
  "workspace.notification.read.v1",
  "workspace.young_notification.list.v1",
  "workspace.calendar.events.list.v1",
  "workspace.young_event_subscription.set.v1",
  "workspace.young_organizer_subscription.set.v1",
  "workspace.young_notification.read.v1",

  "catalog.semester.list.v1",
  "catalog.semester.current.get.v1",
  "catalog.course.search.v1",
  "catalog.course.get.v1",
  "catalog.course.section.list.v1",
  "catalog.section.search.v1",
  "catalog.section.get.v1",
  "catalog.teacher.search.v1",
  "catalog.teacher.get.v1",
  "catalog.teacher.section.list.v1",
  "catalog.bus.route.list.v1",
  "catalog.bus.timetable.get.v1",
  "catalog.bus.departure.next.v1",
  "catalog.weather.get.v1",
  "catalog.young_event.list.v1",
  "catalog.young_event.get.v1",
  "catalog.young_event.get.v2",
  "catalog.young_organizer.list.v1",
  "catalog.young_organizer.get.v1",
  "account.profile.get.v1",
  "account.client_activity.get.v1",
  "community.user.get.v1",
  "workspace.overview.get.v1",
  "workspace.todo.list.v1",
  "workspace.subscription.list.v1",
  "workspace.homework.list.v1",
  "workspace.schedule.list.v1",
  "workspace.exam.list.v1",
  "workspace.todo.create.v1",
  "workspace.todo.update.v1",
  "workspace.todo.delete.v1",
  "workspace.todo.completions.set.v1",
  "workspace.todos.delete.v1",
  "community.section_homework.create.v1",
  "community.section_homework.update.v1",
  "community.section_homework.delete.v1",
  "workspace.homework.completion.set.v1",
  "workspace.homework.completions.set.v1",
  "workspace.subscription.add.v1",
  "workspace.subscription.kind.update.v1",
  "workspace.subscription.remove.v1",
  "workspace.subscription.import.v1",
  "workspace.link.pin.set.v1",
  "workspace.link_pin.batch_set.v1",
  "workspace.bus_preferences.set.v1",
  "community.description.set.v1",
  "community.comment.create.v1",
  "community.comment.update.v1",
  "community.comment.delete.v1",
  "community.comments.delete.v1",
  "community.comment.reaction.add.v1",
  "community.comment.reaction.remove.v1",
  "workspace.upload.session.create.v1",
  "workspace.upload.complete.v1",
  "workspace.upload.rename.v1",
  "workspace.upload.delete.v1",
] as const;

export const persistedGraphqlOperationDefinitions: PersistedGraphqlOperationDefinition[] =
  REGISTRY_ORDER.map((id) => {
    const op = byId.get(id);
    if (!op) throw new Error(`Missing GraphQL operation definition: ${id}`);
    return op;
  });
