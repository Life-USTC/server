import type { PersistedGraphqlOperationDefinition } from "../operation-types";
import {
  pageInfoFields,
  pageSelection,
  sectionFields,
  todoFields,
} from "./fragments";
import { fieldQuery, mutation } from "./helpers";

const notificationPreferenceFields = "channel categories version changesSince";
const weatherReminderFields =
  "version dailyEnabled dailyTime dailyCampus dailyQQ rainEnabled rainCampus rainQQ";
const workspaceReminderFields =
  "id version text frequency weekday timeOfDay cronExpression timezone endDate paused nextAt";
const savedItemStateFields = "type id saved";
const workspaceSectionFields = /* GraphQL */ `
  section {
    id
    jwId
    code
    course { id jwId code nameCn nameEn }
  }
`;

export const workspaceGraphqlOperationDefinitions = [
  fieldQuery("workspace", {
    id: "workspace.saved_item.list.v1",
    title: "List saved items",
    description:
      "Search your favorites by type and text, newest first. Includes only authorized types.",
    operationName: "SavedItems",
    field: "savedItems",
    variables: { type: "String", search: "String", page: "PageInput" },
    selection: pageSelection("type id title subtitle path savedAt"),
    scope: "workspace.saved-item:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.saved_item.get.v1",
    title: "Check a saved item",
    description:
      "Check your favorite using its public type and ID. Class and Young records also require their subscription scope.",
    operationName: "SavedItem",
    field: "savedItem",
    variables: { type: "String!", id: "ID!" },
    selection: savedItemStateFields,
    scope: "workspace.saved-item:read",
  }),
  mutation({
    id: "workspace.saved_item.set.v1",
    title: "Set a saved item",
    description:
      "Save or remove a favorite. Classes change your schedule, events include reminders and organizers supply updates. These types also require the corresponding subscription write scope.",
    document: /* GraphQL */ `
      mutation SavedItemSet($type: String!, $id: ID!, $saved: Boolean!) {
        savedItemSet(type: $type, id: $id, saved: $saved) { ${savedItemStateFields} }
      }
    `,
    scopes: ["workspace.saved-item:write"],
    destructive: false,
    openWorld: false,
  }),
  fieldQuery("workspace", {
    id: "workspace.notice_keyword.list.v1",
    title: "List notice keywords",
    description:
      "List your private keyword subscriptions for new campus notices.",
    operationName: "WorkspaceNoticeKeywords",
    field: "noticeKeywords",
    scope: "workspace.notice-keyword:read",
  }),
  mutation({
    id: "workspace.notice_keyword.set.v1",
    title: "Follow or remove a notice keyword",
    description:
      "Change one inbox subscription. Repeating a follow keeps its original start time.",
    document: /* GraphQL */ `
      mutation WorkspaceNoticeKeywordSet($keyword:String!,$subscribed:Boolean!) {
        workspaceNoticeKeywordSet(keyword:$keyword,subscribed:$subscribed) { keyword subscribed }
      }
    `,
    scopes: ["workspace.notice-keyword:write"],
    destructive: false,
    openWorld: false,
  }),
  fieldQuery("workspace", {
    id: "workspace.weather_reminders.get.v1",
    title: "Read weather reminders",
    description:
      "Read your daily forecast and rain transition settings, including QQ delivery.",
    operationName: "WorkspaceWeatherReminders",
    field: "weatherReminders",
    selection: weatherReminderFields,
    scope: "workspace.notification-preference:read",
  }),
  mutation({
    id: "workspace.weather_reminders.set.v1",
    title: "Set weather reminders",
    description:
      "Set your Shanghai daily forecast clock and rain observations. QQ can mirror an enabled inbox reminder.",
    document: /* GraphQL */ `
      mutation WorkspaceWeatherRemindersSet($input: SetWeatherRemindersInput!) {
        workspaceWeatherRemindersSet(input:$input) { ${weatherReminderFields} }
      }
    `,
    scopes: ["workspace.notification-preference:write"],
    destructive: false,
    openWorld: false,
  }),
  fieldQuery("workspace", {
    id: "workspace.notification_preferences.get.v1",
    title: "Read notification preferences",
    description:
      "Read inbox, QQ and future iOS category choices and their current versions.",
    operationName: "WorkspaceNotificationPreferences",
    field: "notificationPreferences",
    selection: notificationPreferenceFields,
    scope: "workspace.notification-preference:read",
  }),
  mutation({
    id: "workspace.notification_preference.set.v1",
    title: "Set notification preferences",
    description:
      "Replace one channel's categories at its current version. An empty list mutes this channel.",
    document: /* GraphQL */ `
      mutation WorkspaceNotificationPreferenceSet($input: SetNotificationPreferenceInput!) {
        workspaceNotificationPreferenceSet(input:$input) { ${notificationPreferenceFields} }
      }
    `,
    scopes: ["workspace.notification-preference:write"],
    destructive: false,
    openWorld: false,
  }),
  fieldQuery("workspace", {
    id: "workspace.reminder.list.v1",
    title: "List recurring reminders",
    description:
      "List private daily, weekly and cron rules and their next occurrence in creation order.",
    operationName: "WorkspaceReminders",
    field: "reminders",
    variables: { page: "PageInput" },
    selection: pageSelection(/* GraphQL */ `
      id version text frequency weekday timeOfDay cronExpression timezone endDate paused nextAt
    `),
    scope: "workspace.reminder:read",
  }),
  mutation({
    id: "workspace.reminder.create.v1",
    title: "Create a recurring reminder",
    description:
      "Create a daily, weekly or five-field cron reminder. Supply cronExpression instead of timeOfDay for cron. Reuse the UUID on retry. The optional end date is inclusive.",
    document: /* GraphQL */ `
      mutation WorkspaceReminderCreate($input: CreateWorkspaceReminderInput!) {
        workspaceReminderCreate(input:$input) { ${workspaceReminderFields} }
      }
    `,
    scopes: ["workspace.reminder:write"],
    destructive: false,
    openWorld: false,
  }),
  mutation({
    id: "workspace.reminder.update.v1",
    title: "Update a recurring reminder",
    description:
      "Replace one rule at its current version, including its pause state and IANA time zone.",
    document: /* GraphQL */ `
      mutation WorkspaceReminderUpdate($id: Int!, $input: UpdateWorkspaceReminderInput!) {
        workspaceReminderUpdate(id:$id,input:$input) { ${workspaceReminderFields} }
      }
    `,
    scopes: ["workspace.reminder:write"],
    destructive: false,
    openWorld: false,
  }),
  mutation({
    id: "workspace.reminder.delete.v1",
    title: "Delete a recurring reminder",
    description:
      "Delete one private rule and its inbox history at the supplied version.",
    document: /* GraphQL */ `
      mutation WorkspaceReminderDelete($id: Int!, $version: Int!) {
        workspaceReminderDelete(id:$id,version:$version) { id success }
      }
    `,
    scopes: ["workspace.reminder:write"],
    destructive: true,
    openWorld: false,
  }),
  fieldQuery("workspace", {
    id: "workspace.notification.list.v1",
    title: "List campus notifications",
    description:
      "List personal changes and reminders. Delivery selects actionable unread items for a linked channel.",
    operationName: "WorkspaceNotifications",
    field: "notifications",
    variables: { unread: "Boolean", delivery: "Boolean", page: "PageInput" },
    selection: pageSelection(/* GraphQL */ `
      id kind title body bodyEn href sourceId youngId organizerId startsAt endsAt location roomCode coveredAt createdAt readAt expiresAt
    `),
    scope: "workspace.notification:read",
  }),
  mutation({
    id: "workspace.notification.read.v1",
    title: "Mark a campus notification read",
    description: "Mark an item from the current user's inbox as read.",
    document: /* GraphQL */ `
      mutation WorkspaceNotificationRead($id: ID!) {
        workspaceNotificationRead(id: $id) { id success }
      }
    `,
    scopes: ["workspace.notification:write"],
    destructive: false,
    openWorld: false,
  }),
  fieldQuery("workspace", {
    id: "workspace.overview.get.v1",
    title: "Get workspace overview",
    description:
      "Returns bounded personal workspace counts at an optional instant.",
    operationName: "WorkspaceOverview",
    field: "overview",
    variables: { atTime: "DateTime" },
    selection: /* GraphQL */ `
      atTime
      today
      homeworkWindowEnd
      incompleteTodos
      completedTodos
      overdueTodos
      pendingHomeworks
      dueSoonHomeworks
      todaySchedules
      upcomingExams
    `,
    scope: "workspace.overview:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.todo.list.v1",
    title: "List workspace todos",
    description:
      "Lists the authenticated workspace's todos with filters and bounded pagination.",
    operationName: "WorkspaceTodos",
    field: "todos",
    variables: { filter: "TodoFilter", page: "PageInput" },
    selection: pageSelection(todoFields),
    scope: "workspace.todo:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.subscription.list.v1",
    title: "List saved sections",
    description: "List your saved sections one page at a time.",
    operationName: "WorkspaceSubscribedSections",
    field: "subscribedSections",
    variables: { page: "PageInput" },
    selection: pageSelection(/* GraphQL */ `
      kind
      section { ${sectionFields} }
    `),
    scope: "workspace.subscription:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.homework.list.v1",
    title: "List workspace homeworks",
    description:
      "Lists the authenticated workspace's homeworks with filters and bounded pagination.",
    operationName: "WorkspaceHomeworks",
    field: "homeworks",
    variables: { filter: "HomeworkFilter", page: "PageInput" },
    selection: pageSelection(/* GraphQL */ `
      id
      title
      isMajor
      requiresTeam
      publishedAt
      submissionStartAt
      submissionDueAt
      createdAt
      updatedAt
      completed
      completedAt
      completionRequired
      commentCount
      ${workspaceSectionFields}
    `),
    scope: "workspace.homework:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.schedule.list.v1",
    title: "List workspace schedules",
    description:
      "Lists the authenticated workspace's schedules with filters and bounded pagination.",
    operationName: "WorkspaceSchedules",
    field: "schedules",
    variables: { filter: "ScheduleFilter", page: "PageInput" },
    selection: pageSelection(/* GraphQL */ `
      id
      periods
      date
      weekday
      startTime
      endTime
      experiment
      customPlace
      lessonType
      weekIndex
      startUnit
      endUnit
      room {
        id
        jwId
        code
        nameCn
        nameEn
      }
      scheduleGroup {
        id
        jwId
        no
        isDefault
      }
      ${workspaceSectionFields}
    `),
    scope: "workspace.schedule:read",
  }),
  fieldQuery("workspace", {
    id: "workspace.exam.list.v1",
    title: "List workspace exams",
    description:
      "Lists the authenticated workspace's exams with filters and bounded pagination.",
    operationName: "WorkspaceExams",
    field: "exams",
    variables: { filter: "ExamFilter", page: "PageInput" },
    selection: pageSelection(/* GraphQL */ `
      id
      jwId
      examType
      startTime
      endTime
      examDate
      examTakeCount
      examMode
      examBatch {
        id
        nameCn
        nameEn
      }
      examRooms(page: { pageSize: 10 }) {
        items {
          id
          room
          count
        }
        pageInfo {
          ${pageInfoFields}
        }
      }
      ${workspaceSectionFields}
    `),
    scope: "workspace.exam:read",
  }),
  mutation({
    id: "workspace.todo.create.v1",
    title: "Create todo",
    description: "Creates a todo owned by the authenticated workspace.",
    document: /* GraphQL */ `
      mutation TodoCreate($input: CreateTodoInput!) {
        todoCreate(input: $input) {
          id
        }
      }
    `,
    scopes: ["workspace.todo:write"],
    destructive: false,
    openWorld: false,
  }),
  mutation({
    id: "workspace.todo.update.v1",
    title: "Update todo",
    description: "Updates a todo owned by the authenticated workspace.",
    document: /* GraphQL */ `
      mutation TodoUpdate($id: ID!, $input: UpdateTodoInput!) {
        todoUpdate(id: $id, input: $input) {
          id
        }
      }
    `,
    scopes: ["workspace.todo:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.todo.delete.v1",
    title: "Delete todo",
    description: "Deletes a todo owned by the authenticated workspace.",
    document: /* GraphQL */ `
      mutation TodoDelete($id: ID!) {
        todoDelete(id: $id) {
          id
          success
        }
      }
    `,
    scopes: ["workspace.todo:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.todo.completions.set.v1",
    title: "Set todo completions in batch",
    description:
      "Sets completion state for up to 100 workspace-owned todos with per-item results.",
    document: /* GraphQL */ `
      mutation TodoSetCompletionsBatch(
        $items: [TodoCompletionBatchItemInput!]!
      ) {
        todoCompletionsSet(items: $items) {
          results {
            success
            todoId
            completed
            error {
              code
              message
            }
          }
        }
      }
    `,
    scopes: ["workspace.todo:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.todos.delete.v1",
    title: "Delete todos in batch",
    description:
      "Deletes up to 100 workspace-owned todos with per-item results.",
    document: /* GraphQL */ `
      mutation TodoDeleteBatch($ids: [ID!]!) {
        todosDelete(ids: $ids) {
          results {
            success
            id
            error {
              code
              message
            }
          }
        }
      }
    `,
    scopes: ["workspace.todo:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.homework.completion.set.v1",
    title: "Set homework completion",
    description:
      "Sets the authenticated workspace's personal completion state for homework.",
    document: /* GraphQL */ `
      mutation HomeworkSetCompletion(
        $homeworkId: ID!
        $completed: Boolean!
      ) {
        homeworkCompletionSet(
          homeworkId: $homeworkId
          completed: $completed
        ) {
          homeworkId
          completed
          completedAt
        }
      }
    `,
    scopes: ["workspace.homework:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.homework.completions.set.v1",
    title: "Set homework completions in batch",
    description:
      "Sets personal completion state for up to 100 homework items with per-item results.",
    document: /* GraphQL */ `
      mutation HomeworkSetCompletionsBatch(
        $items: [HomeworkCompletionBatchItemInput!]!
      ) {
        homeworkCompletionsSet(items: $items) {
          results {
            success
            homeworkId
            completed
            completedAt
            error {
              code
              message
            }
          }
        }
      }
    `,
    scopes: ["workspace.homework:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.subscription.add.v1",
    title: "Save a section",
    description:
      "Add a section to your personal timetable, exams and assignments. Saving leaves official enrollment unchanged.",
    document: /* GraphQL */ `
      mutation SubscriptionSubscribeSection($jwId: Int!) {
        subscriptionAdd(jwId: $jwId) {
          sectionJwId
          subscribed
        }
      }
    `,
    scopes: ["workspace.subscription:write"],
    destructive: false,
    openWorld: false,
  }),
  mutation({
    id: "workspace.subscription.kind.update.v1",
    title: "Change your role in a saved section",
    description:
      "Change your personal role for a saved section without granting teaching permissions.",
    document: /* GraphQL */ `
      mutation SubscriptionKindUpdate($jwId: Int!, $kind: SubscriptionKind!) {
        subscriptionKindUpdate(jwId: $jwId, kind: $kind) { sectionJwId kind }
      }
    `,
    scopes: ["workspace.subscription:write"],
    destructive: false,
    openWorld: false,
  }),
  mutation({
    id: "workspace.subscription.remove.v1",
    title: "Remove a saved section",
    description: "Remove a section from your favorites and personal schedule.",
    document: /* GraphQL */ `
      mutation SubscriptionUnsubscribeSection($jwId: Int!) {
        subscriptionRemove(jwId: $jwId) {
          sectionJwId
          subscribed
        }
      }
    `,
    scopes: ["workspace.subscription:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.subscription.import.v1",
    title: "Save or remove multiple sections",
    description:
      "Use public section codes to update your favorites and personal schedule. Official enrollment is unchanged.",
    document: /* GraphQL */ `
      mutation SubscriptionUpdateSectionsBatch(
        $input: UpdateSectionSubscriptionsInput!
      ) {
        subscriptionsImport(input: $input) {
          action
          semesterId
          matchedCodes
          unmatchedCodes
          addedCount
          removedCount
          unchangedCount
          total
        }
      }
    `,
    scopes: ["workspace.subscription:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.link.pin.set.v1",
    title: "Set workspace link pin state",
    description: "Pins or unpins one catalog link for the workspace.",
    document: /* GraphQL */ `
      mutation WorkspaceSetLinkPinState($slug: String!, $pinned: Boolean!) {
        linkPinSet(slug: $slug, pinned: $pinned) {
          slug
          pinned
          pinnedSlugs
          maxPinnedLinks
        }
      }
    `,
    scopes: ["workspace.link-pin:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.link_pin.batch_set.v1",
    title: "Set workspace link pin states in batch",
    description:
      "Applies up to 10 workspace pin changes in order and returns the final pin state.",
    document: /* GraphQL */ `
      mutation WorkspaceSetLinkPinStatesBatch(
        $items: [WorkspaceLinkPinBatchItemInput!]!
      ) {
        linkPinsSet(items: $items) {
          pinnedSlugs
          maxPinnedLinks
        }
      }
    `,
    scopes: ["workspace.link-pin:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.bus_preferences.set.v1",
    title: "Save bus preferences",
    description: "Saves the authenticated workspace's campus bus preferences.",
    document: /* GraphQL */ `
      mutation BusSavePreferences($input: BusPreferenceInput!) {
        busPreferencesSet(input: $input) {
          preferredOriginCampusId
          preferredDestinationCampusId
          showDepartedTrips
        }
      }
    `,
    scopes: ["workspace.bus-preferences:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.upload.session.create.v1",
    title: "Create upload session",
    description:
      "Reserves quota and returns metadata for the authenticated on-site object upload workflow; bounded stale-session cleanup removes expired reservation rows only.",
    document: /* GraphQL */ `
      mutation UploadCreateSession($input: CreateUploadSessionInput!) {
        uploadSessionCreate(input: $input) {
          key
          url
          maxFileSizeBytes
          quotaBytes
          usedBytes
        }
      }
    `,
    scopes: ["workspace.upload:write"],
    destructive: true,
    openWorld: true,
  }),
  mutation({
    id: "workspace.upload.complete.v1",
    title: "Complete upload",
    description:
      "Validates an already-uploaded R2 object and commits its owned metadata; failure leaves R2 lifecycle cleanup to the dedicated storage workflow.",
    document: /* GraphQL */ `
      mutation UploadComplete($input: CompleteUploadSessionInput!) {
        uploadSessionComplete(input: $input) {
          upload {
            id
            key
            filename
            size
            createdAt
          }
          usedBytes
          quotaBytes
        }
      }
    `,
    scopes: ["workspace.upload:write"],
    destructive: true,
    openWorld: true,
  }),
  mutation({
    id: "workspace.upload.rename.v1",
    title: "Rename upload",
    description: "Renames one upload owned by the authenticated workspace.",
    document: /* GraphQL */ `
      mutation UploadRename($id: ID!, $filename: String!) {
        uploadRename(id: $id, filename: $filename) {
          upload {
            id
            key
            filename
            size
            createdAt
          }
        }
      }
    `,
    scopes: ["workspace.upload:write"],
    destructive: true,
    openWorld: false,
  }),
  mutation({
    id: "workspace.upload.delete.v1",
    title: "Delete upload",
    description:
      "Deletes one workspace-owned R2 object before transactionally deleting its metadata and recording the audit entry.",
    document: /* GraphQL */ `
      mutation UploadDelete($id: ID!) {
        uploadDelete(id: $id) {
          id
          success
          deletedSize
        }
      }
    `,
    scopes: ["workspace.upload:write"],
    destructive: true,
    openWorld: true,
  }),
] as const satisfies readonly PersistedGraphqlOperationDefinition[];
