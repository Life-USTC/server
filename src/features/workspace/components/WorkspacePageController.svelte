<script lang="ts">
import { onMount, untrack } from "svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import CollectionViewToggle from "#lib/components/CollectionViewToggle.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import CommentsPanel from "@/features/comments/components/CommentsPanel.svelte";
import { calendarEventsForDay } from "@/features/workspace/lib/calendar";
import { examTimeLabel } from "@/features/workspace/lib/exams";
import { namePrimary } from "@/features/workspace/lib/localized-names";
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
  type CatalogLinkItem,
  type TodoItem,
  type WorkspaceActionData,
  type WorkspacePageData,
} from "@/features/workspace/lib/workspace-controller-types";
import { linkIconLabel } from "@/features/workspace/lib/workspace-link-icon";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import { createWorkspacePageControllerActions } from "@/features/workspace/lib/workspace-page-controller-actions";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import { page as routePage } from "$app/state";
import BusTab from "./BusTab.svelte";
import CalendarTab from "./CalendarTab.svelte";
import ExamsTab from "./ExamsTab.svelte";
import HomeworksTab from "./HomeworksTab.svelte";
import LinksTab from "./LinksTab.svelte";
import SubscriptionsTab from "./SubscriptionsTab.svelte";
import type { WorkspaceSubscriptionsTabProps } from "./subscription-tab-types";
import TodosTab from "./TodosTab.svelte";
import WorkspaceTaskAddButton from "./WorkspaceTaskAddButton.svelte";
import type { WorkspaceCalendarTabProps } from "./workspace-calendar-component-types";

type CollectionView = "cards" | "list";
type PageData = WorkspacePageData;
type ActionData = WorkspaceActionData;

interface Props {
  data: PageData;
  form?: ActionData | undefined;
}

let { data, form = undefined }: Props = $props();

const state = $state({
  ...createWorkspaceControllerDefaultState(),
  homeworkView: "cards" as CollectionView,
  examView: "cards" as CollectionView,
});
let catalogLinkSourceItems: CatalogLinkItem[] = $derived(
  isSignedWorkspaceData(data) ? (data.links?.catalogLinks ?? []) : [],
);
let todoSourceItems: TodoItem[] = $derived(
  isSignedWorkspaceData(data) ? (data.todos ?? []) : [],
);
let copy = $derived(data.copy);
let actionError = $derived(form?.error ?? "");
let commonCopy = $derived(copy.common);
let workspaceCopy = $derived(copy.workspace);
let busCopy = $derived(copy.bus);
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

let catalogLinkGroupLabels = $derived(workspaceCopy.linkHub.groups);

const {
  calendarTimelineItemsForDay,
  confirmImportSections,
  createHomeworkAction,
  createTodoAction,
  deleteTodo,
  examMetadataLabels,
  matchImportSections,
  mount,
  nameSecondary,
  openBulkImportDialog,
  openCreateHomeworkDialog,
  openTodoEditor,
  removeSubscribedSection,
  resetBulkImport,
  searchQuickAddSections,
  setCalendarDay,
  submitWorkspaceLinkPin,
  subscribeQuickAddSections,
  syncCalendarStateFromUrl,
  toggleHomeworkCompletion,
  toggleImportSectionSelection,
  toggleTodoCompletion,
  updateTodoAction,
} = createWorkspacePageControllerActions({
  state,
  getCalendarData: () => calendarData,
  getCatalogLinkSourceItems: () => catalogLinkSourceItems,
  getCopy: () => copy,
  getData: () => data,
  getHomeworkItems: () => homeworkItems,
  getSignedData: () => signedData,
  getTodoSourceItems: () => todoSourceItems,
  setCatalogLinkSourceItems: (v) => {
    catalogLinkSourceItems = v;
  },
  setHomeworkItems: (v) => {
    homeworkItems = v;
  },
  setTodoSourceItems: (v) => {
    todoSourceItems = v;
  },
});

let derivedState = $derived(
  buildWorkspaceControllerDerivedState({
    catalogLinkGroupLabels,
    data,
    dateFallback: sectionCopy.dateTBD,
    linkSearchQuery: state.linkSearchQuery,
    notAvailable: workspaceCopy.notAvailable,
    currentCatalogLinkItems: catalogLinkSourceItems,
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
let examRows = $derived(derivedState.examRows);
let catalogLinkItems = $derived(derivedState.catalogLinkItems);
let signedLinkGroups = $derived(derivedState.signedLinkGroups);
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

onMount(mount);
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
    {#if signedData.tab === "todos"}
      <TodosTab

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
    {:else if signedData.tab === "homeworks" && signedData.homeworks}
      <HomeworksTab
        view={state.homeworkView}
        canWriteShared={signedData.homeworkCapabilities?.canWriteShared === true}

        {CommentsPanel}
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
    {:else if signedData.tab === "exams" && signedData.subscriptions}
      {@const examSignedData = signedData as NonNullable<typeof signedData> & { subscriptions: NonNullable<typeof signedData.subscriptions> }}
      <ExamsTab
        view={state.examView}

        {workspaceCopy}
        {subscriptionsCopy}
        {sectionCopy}
        signedData={examSignedData}
        {workspaceTabHref}
        {examTimeLabel}
        {examMetadataLabels}
        {namePrimary}
        {examRows}
        locale={data.locale}
      />
    {:else if signedData.tab === "subscriptions" && signedData.subscriptions}
      <SubscriptionsTab
        {workspaceCopy}
        {sectionCopy}
        {subscriptionsCopy}
        signedData={signedData as WorkspaceSubscriptionsTabProps["signedData"]}
        {selectedImportSectionIdSet}
        {canMatchImportSections}
        {formatMessage}
        {namePrimary}
        {nameSecondary}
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
    {:else if signedData.tab === "links"}
      <LinksTab
        {workspaceCopy}
        {submitWorkspaceLinkPin}
        {linkIconLabel}
        linkReturnTo={state.linkReturnTo}
        linkActionError={state.linkActionError}
        updatingCatalogLinkSlug={state.updatingCatalogLinkSlug}
        groups={signedLinkGroups}
        bind:linkSearchQuery={state.linkSearchQuery}
      />
    {:else if signedData.tab === "bus"}
      <BusTab
        {busCopy}
        bus={signedData.bus ?? null}
        savePreferences={true}
      />
    {:else if signedData.tab === "calendar"}
      <CalendarTab explicitSemester={routePage.url.searchParams.has("calendarSemester")} {workspaceCopy} {sectionCopy} {subscriptionsCopy} {calendarData}
        signedData={signedData as WorkspaceCalendarTabProps["signedData"]}
        {setCalendarDay} {calendarEventsForDay} {calendarTimelineItemsForDay}
        calendarView={state.calendarView} calendarDay={state.calendarDay}
        calendarMonth={state.calendarMonth} calendarWeekStart={state.calendarWeekStart}
      />
    {/if}
  {:else if data.signedIn && data.userMissing}
    <Alert.Message>{commonCopy.userNotFound}</Alert.Message>
  {/if}
</CollectionPage>
