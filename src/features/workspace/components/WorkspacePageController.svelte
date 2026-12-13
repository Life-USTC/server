<script lang="ts">
import { untrack } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import CollectionViewToggle from "#lib/components/CollectionViewToggle.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { calendarEventsForDay } from "@/features/workspace/lib/calendar";
import {
  namePrimary,
  nameSecondary,
} from "@/features/workspace/lib/localized-names";
import {
  formatMessage,
  referenceDate,
} from "@/features/workspace/lib/overview";
import {
  todoPriorityOptions as buildTodoPriorityOptions,
  todoPriorityOrder,
} from "@/features/workspace/lib/todos/display";
import { createWorkspaceControllerDefaultState } from "@/features/workspace/lib/workspace-controller-default-state";
import {
  applyLocalHomeworkItemsToSignedData,
  applyLocalTodoItemsToSignedData,
  buildWorkspaceControllerDerivedState,
} from "@/features/workspace/lib/workspace-controller-derived-state";
import { isSignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-type-guards";
import {
  type TodoItem,
  type WorkspaceActionData,
  type WorkspacePageData,
} from "@/features/workspace/lib/workspace-controller-types";
import { createWorkspacePageControllerActions } from "@/features/workspace/lib/workspace-page-controller-actions";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import { page as routePage } from "$app/state";
import type { WorkspaceSubscriptionsTabProps } from "./subscription-tab-types";
import WorkspaceTaskAddButton from "./WorkspaceTaskAddButton.svelte";
import type { WorkspaceTabView } from "./workspace-tab-view";

type CollectionView = "cards" | "list";

interface Props {
  data: WorkspacePageData & { panel: WorkspaceTabView };
  form?: WorkspaceActionData;
}

let { data, form = undefined }: Props = $props();
const panel = $derived(data.panel);

const state = $state({
  ...createWorkspaceControllerDefaultState(),
  homeworkView: "cards" as CollectionView,
  examView: "cards" as CollectionView,
});
let todoSourceItems: TodoItem[] = $derived(
  isSignedWorkspaceData(data) ? (data.todos ?? []) : [],
);
let copy = $derived(data.copy);
let actionError = $derived(form?.error ?? "");
let commonCopy = $derived(copy.common);
let workspaceCopy = $derived(copy.workspace);
let homeworksCopy = $derived(copy.homeworks);
let homeworkCopy = $derived(copy.myHomeworks);
let sectionCopy = $derived(copy.sectionDetail);
let subscriptionsCopy = $derived(copy.subscriptions);
let todosCopy = $derived(copy.todos);
let commentsCopy = $derived(copy.comments);
let pageTitle = $derived(
  data.signedIn && data.mainContentLabel
    ? data.mainContentLabel
    : copy.metadata.home,
);
let todoPriorityOptions = $derived(
  buildTodoPriorityOptions(todoPriorityOrder, todosCopy),
);

const {
  calendarTimelineItemsForDay,
  confirmImportSections,
  createHomeworkAction,
  createTodoAction,
  deleteTodo,
  matchImportSections,
  openBulkImportDialog,
  openCreateHomeworkDialog,
  openTodoEditor,
  removeSubscribedSection,
  resetBulkImport,
  searchQuickAddSections,
  setCalendarDay,
  subscribeQuickAddSections,
  syncCalendarStateFromUrl,
  toggleHomeworkCompletion,
  toggleImportSectionSelection,
  toggleTodoCompletion,
  updateTodoAction,
} = createWorkspacePageControllerActions({
  state,
  getCalendarData: () => calendarData,
  getCopy: () => copy,
  getData: () => data,
  getHomeworkItems: () => homeworkItems,
  getSignedData: () => signedData,
  getTodoSourceItems: () => todoSourceItems,
  setHomeworkItems: (v) => {
    homeworkItems = v;
  },
  setTodoSourceItems: (v) => {
    todoSourceItems = v;
  },
});

let derivedState = $derived(
  buildWorkspaceControllerDerivedState({
    data,
    currentTodoItems: todoSourceItems,
  }),
);
let homeworkItems = $derived(derivedState.homeworkItems);
let signedData = $derived(
  applyLocalTodoItemsToSignedData(
    applyLocalHomeworkItemsToSignedData(derivedState.signedData, homeworkItems),
    todoSourceItems,
  ),
);
const showHomeworkActions = $derived(
  signedData?.tab === "homeworks" &&
    Boolean(signedData.homeworks) &&
    hasWorkspaceSubscriptions(signedData),
);
const showExamActions = $derived(
  signedData?.tab === "exams" && hasWorkspaceSubscriptions(signedData),
);
const showCollectionActions = $derived(showHomeworkActions || showExamActions);
let homeworkReferenceDate = $derived(referenceDate(signedData?.referenceNow));
let calendarData = $derived(derivedState.calendarData);
untrack(() =>
  syncCalendarStateFromUrl(new URL(routePage.url.href), calendarData),
);
$effect.pre(() => {
  syncCalendarStateFromUrl(new URL(routePage.url.href), calendarData);
});
let selectedImportSectionIdSet = $derived(
  new Set(state.selectedImportSectionIds),
);
let canMatchImportSections = $derived(
  state.bulkImportSemesterId !== "" &&
    state.bulkImportText.trim().length > 0 &&
    !state.isMatchingSections,
);
</script>

<svelte:head><title>{pageTitle} - Life@USTC</title></svelte:head>

{#snippet pageActions()}
  {#if signedData?.tab === "todos"}
    <WorkspaceTaskAddButton

      label={String(todosCopy.addButton)}

      onclick={() => { state.createTodoError = ""; state.showCreateTodo = true; }}
    />
  {:else if showHomeworkActions}
    <CollectionViewToggle view={state.homeworkView} copy={commonCopy.collectionView} onChange={(view) => { state.homeworkView = view; }} />
    <WorkspaceTaskAddButton

      disabled={signedData?.homeworkCapabilities?.canWriteShared !== true}
      label={homeworksCopy.addButton}

      onclick={openCreateHomeworkDialog}
    />
  {:else if showExamActions}
    <CollectionViewToggle view={state.examView} copy={commonCopy.collectionView} onChange={(view) => { state.examView = view; }} />
  {/if}
{/snippet}

<CollectionPage
  density="compact"
  actionsClass={showCollectionActions ? "w-auto justify-end gap-1.5 self-center" : undefined}
  actions={showCollectionActions || signedData?.tab === "todos" ? pageActions : undefined}
  panel={false}
  title={data.signedIn && data.mainContentLabel ? data.mainContentLabel : undefined}
>

  {#if actionError}
    <Alert.Message variant="destructive">{actionError}</Alert.Message>
  {/if}

  {#if signedData}
    {#if panel?.tab === "todos"}
      <panel.Component
        hasTodoItems={(signedData.todos?.length ?? 0) > 0}
        {todosCopy}
        {workspaceCopy}
        {sectionCopy}
        {commentsCopy}
        locale={data.locale}
        {todoPriorityOptions}
        referenceDate={homeworkReferenceDate}
        {openTodoEditor}
        {toggleTodoCompletion}
        {deleteTodo}
        {createTodoAction}
        {updateTodoAction}
        todoItems={signedData.todos ?? []}
        {commonCopy}
        todoActionError={state.todoActionError}
        todoSavingById={state.todoSavingById}
        isCreatingTodo={state.isCreatingTodo}
        isUpdatingTodo={state.isUpdatingTodo}
        bind:showCreateTodo={state.showCreateTodo}
        bind:selectedTodo={state.selectedTodo}
        bind:editingTodo={state.editingTodo}
        bind:createTodoError={state.createTodoError}
        bind:editTodoError={state.editTodoError}
      />
    {:else if panel?.tab === "homeworks" && signedData.homeworks}
      <panel.Component
        view={state.homeworkView}
        canWriteShared={signedData.homeworkCapabilities?.canWriteShared === true}

        {commonCopy}
        {workspaceCopy}
        {sectionCopy}
        {homeworksCopy}
        {homeworkCopy}
        homeworkActionError={state.homeworkActionError}
        {commentsCopy}
        locale={data.locale}
        {signedData}
        referenceDate={homeworkReferenceDate}
        {toggleHomeworkCompletion}
        {createHomeworkAction}
        bind:showCreateHomework={state.showCreateHomework}
        bind:createHomeworkAdvancedOpen={state.createHomeworkAdvancedOpen}
        bind:createHomeworkPublishedAt={state.createHomeworkPublishedAt}
        bind:createHomeworkSectionId={state.createHomeworkSectionId}
        bind:createHomeworkSubmissionDueAt={state.createHomeworkSubmissionDueAt}
        bind:createHomeworkSubmissionStartAt={state.createHomeworkSubmissionStartAt}
        bind:selectedHomework={state.selectedHomework}
        bind:homeworkItems
        bind:homeworkSavingById={state.homeworkSavingById}
        bind:createHomeworkError={state.createHomeworkError}
        bind:isCreatingHomework={state.isCreatingHomework}
      />
    {:else if panel?.tab === "exams" && signedData.subscriptions}
      <panel.Component {signedData} view={state.examView} />
    {:else if panel?.tab === "subscriptions" && signedData.subscriptions}
      <panel.Component
        {workspaceCopy}
        {sectionCopy}
        {subscriptionsCopy}
        signedData={signedData as WorkspaceSubscriptionsTabProps["signedData"]}
        {selectedImportSectionIdSet}
        {canMatchImportSections}
        {formatMessage}
        {namePrimary}
        nameSecondary={(item) => nameSecondary(item, data.locale)}
        {resetBulkImport}
        {searchQuickAddSections}
        {openBulkImportDialog}
        {toggleImportSectionSelection}
        {matchImportSections}
        {confirmImportSections}
        {removeSubscribedSection}
        bulkImportMessage={state.bulkImportMessage}
        bulkImportError={state.bulkImportError}
        isMatchingSections={state.isMatchingSections}
        isImportingSections={state.isImportingSections}
        removingSectionId={state.removingSectionId}
        {subscribeQuickAddSections}
        subscriptionActionError={state.subscriptionActionError}
        matchedSections={state.matchedSections}
        unmatchedSectionCodes={state.unmatchedSectionCodes}
        bind:isBulkImportOpen={state.isBulkImportOpen}
        bind:isConfirmImportOpen={state.isConfirmImportOpen}
        bind:bulkImportSemesterId={state.bulkImportSemesterId}
        bind:bulkImportText={state.bulkImportText}
      />
    {:else if panel?.tab === "calendar"}
      <panel.Component explicitSemester={routePage.url.searchParams.has("calendarSemester")} {workspaceCopy} {sectionCopy} {subscriptionsCopy} {calendarData}
        locale={signedData.locale} loadedForUserId={signedData.navStats.user.id}
        academic={hasWorkspaceSubscriptions(signedData)}
        calendarLinkState={signedData.calendarLinkState} calendarSubscriptionUrl={signedData.calendarSubscriptionUrl}
        {setCalendarDay} {calendarEventsForDay} {calendarTimelineItemsForDay}
        calendarView={state.calendarView} calendarDay={state.calendarDay}
        calendarMonth={state.calendarMonth} calendarWeekStart={state.calendarWeekStart}
      />
    {/if}
  {:else if data.signedIn && data.userMissing}
    <Alert.Message>{commonCopy.userNotFound}</Alert.Message>
  {/if}
</CollectionPage>
