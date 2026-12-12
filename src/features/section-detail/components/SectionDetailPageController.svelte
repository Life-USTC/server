<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onMount, type Snippet, tick } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import { nextHomeworkClassStarts } from "@/features/homeworks/lib/homework-due-shortcuts";
import SectionDetailPageHead from "@/features/section-detail/components/SectionDetailPageHead.svelte";
import {
  loadSectionHomeworkAuditLogs,
  loadSectionHomeworkDetail,
} from "@/features/section-detail/lib/homeworks";
import { createSectionCalendarClipboardActions } from "@/features/section-detail/lib/section-detail-calendar-clipboard-actions";
import { buildSectionDetailCalendarEvents } from "@/features/section-detail/lib/section-detail-calendar-events";
import { sectionDetailCalendarUrls } from "@/features/section-detail/lib/section-detail-calendar-urls";
import { createSectionDetailControllerDefaultState } from "@/features/section-detail/lib/section-detail-controller-default-state";
import {
  type HomeworkAuditLog,
  type SectionDetailActionData,
  type SectionDetailPageData,
  type SectionHomework,
} from "@/features/section-detail/lib/section-detail-controller-helpers";
import {
  buildSectionDetailCommentTargets,
  buildSectionPeriodDetailRows,
  canManageSectionHomework,
  canWriteSectionHomework,
} from "@/features/section-detail/lib/section-detail-derived-state";
import { createSectionDetailDisplayActions } from "@/features/section-detail/lib/section-detail-display-actions";
import { createSectionDetailHomeworkActions } from "@/features/section-detail/lib/section-detail-homework-actions";
import {
  sectionDetailNavigationTabs,
  sectionTableAnchor,
} from "@/features/section-detail/lib/section-detail-tab";
import {
  createSectionDetailTabPanelSsrSeedFromPageData,
  createSectionDetailTabPanelStore,
} from "@/features/section-detail/lib/section-detail-tab-client";
import { createSectionDetailUiActions } from "@/features/section-detail/lib/section-detail-ui-actions";
import { fetchSectionPersonalData } from "@/features/section-detail/lib/section-personal-client";
import {
  activeDetailTab,
  detailTabHref,
} from "@/lib/components/shell/detail-navigation";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { formatCampusDate, formatCampusDateTime } from "@/lib/time/campus-date";
import { page } from "$app/state";
import SectionDetailHeader from "./SectionDetailHeader.svelte";
import SectionDetailPrimaryActions from "./SectionDetailPrimaryActions.svelte";
import SectionSubscribeDialog from "./SectionSubscribeDialog.svelte";
export let content: Snippet<[typeof pageContent]>;

type PageData = SectionDetailPageData;
type ActionData = SectionDetailActionData;

export let data: PageData;
export let form: ActionData;

let state = createSectionDetailControllerDefaultState(data);

function set<K extends keyof typeof state>(key: K) {
  return (value: (typeof state)[K]) => {
    state[key] = value;
  };
}

const shellViewer = getShellViewer();
let streamLoading = true;
let personalLoading = true;
let personalFailed = false;
let personalAbortController: AbortController | null = null;
let personalViewer: PageData["viewer"] = {
  signedIn: false,
  isSubscribed: false,
};
$: viewer = {
  ...personalViewer,
  loading: personalLoading,
  failed: personalFailed,
};
$: personalReady = !personalLoading && !personalFailed;
$: showPersonalStatus = personalReady && viewer.signedIn === true;
$: pageLoading = streamLoading || personalLoading;
async function loadPersonalData() {
  if ($shellViewer.status !== "ready") {
    personalFailed = $shellViewer.status === "error";
    personalLoading = !personalFailed;
    if (personalFailed) await shellViewer.retry();
    return;
  }
  personalAbortController?.abort();
  const controller = new AbortController();
  personalAbortController = controller;
  personalLoading = true;
  personalFailed = false;
  try {
    const result = await fetchSectionPersonalData({
      jwId: data.section.jwId,
      focusedHomeworkId: data.focusedHomeworkId ?? null,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    personalViewer = result.viewer;
    state.homeworkViewer = result.homeworkData.viewer;
    state.homeworks = result.homeworkData.homeworks;
    state.homeworkAuditLogs = result.homeworkData.auditLogs;
    syncFocusedHomework(state.homeworks);
  } catch {
    if (!controller.signal.aborted) personalFailed = true;
  } finally {
    if (!controller.signal.aborted) personalLoading = false;
  }
}
let streamError: string | null = null;
const tabPanelStore = createSectionDetailTabPanelStore(
  data.homeworkData.viewer.userId ?? null,
  createSectionDetailTabPanelSsrSeedFromPageData(
    data,
    data.homeworkData.viewer.userId ?? null,
  ),
);
let tabPanelState = tabPanelStore.getState();

function overlayField<T>(overlayValue: T[], sectionValue: T[]) {
  return overlayValue.length > 0 ? overlayValue : sectionValue;
}

$: displaySection = {
  ...data.section,
  exams: overlayField(
    tabPanelState.sectionOverlay.exams,
    data.section.exams ?? [],
  ),
  schedules: overlayField(
    tabPanelState.sectionOverlay.schedules,
    data.section.schedules ?? [],
  ),
  teachers: overlayField(
    tabPanelState.sectionOverlay.teachers,
    data.section.teachers ?? [],
  ),
};
$: panelDescriptionData = tabPanelStore.isLoaded("introduction")
  ? tabPanelState.descriptionData
  : data.descriptionData;

function syncFocusedHomework(homeworks: SectionHomework[]) {
  if (data.focusedHomeworkId == null) return;
  const focused = homeworks.find(
    (homework) => homework.id === data.focusedHomeworkId,
  );
  if (focused) {
    state.selectedHomework = focused;
  }
}

let homeworkDetailRequest = 0;
let homeworkAuditRequest = 0;

async function selectHomework(homework: SectionHomework) {
  const requestId = ++homeworkDetailRequest;
  try {
    const detail = await loadSectionHomeworkDetail<
      SectionHomework,
      HomeworkAuditLog
    >(homework.id, _sectionCopy.operationFailed);
    if (requestId !== homeworkDetailRequest) return;

    const { section: _section, ...scopedHomework } = detail.homework;
    state.homeworkAuditLogs = detail.auditLogs;
    state.selectedHomework = scopedHomework;
  } catch (error) {
    if (requestId !== homeworkDetailRequest) return;
    state.homeworkMessage =
      error instanceof Error ? error.message : _sectionCopy.operationFailed;
  }
}

async function loadHomeworkAuditLogs() {
  const requestId = ++homeworkAuditRequest;
  try {
    const auditLogs = await loadSectionHomeworkAuditLogs<HomeworkAuditLog>(
      data.section.id,
      _sectionCopy.operationFailed,
    );
    if (requestId !== homeworkAuditRequest || !state.isHomeworkAuditDialogOpen)
      return;
    state.homeworkAuditLogs = auditLogs;
  } catch (error) {
    if (requestId !== homeworkAuditRequest || !state.isHomeworkAuditDialogOpen)
      return;
    state.homeworkMessage =
      error instanceof Error ? error.message : _sectionCopy.operationFailed;
  }
}

async function ensureStreamPanelsLoaded() {
  const panelInput = {
    errorMessage: _sectionCopy.operationFailed,
    jwId: Number(data.section.jwId),
    locale: data.locale,
    sectionId: Number(data.section.id),
  };
  streamLoading = true;
  streamError = null;
  try {
    const results = await Promise.allSettled([
      tabPanelStore.ensureLoaded("schedule", panelInput),
      tabPanelStore.ensureLoaded("teachers", panelInput),
    ]);
    tabPanelState = tabPanelStore.getState();
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
    syncFocusedHomework(state.homeworks);
  } catch {
    streamError = _sectionCopy.operationFailed;
  } finally {
    streamLoading = false;
  }
}

function retryStreamPanels() {
  void loadPersonalData();
  void ensureStreamPanelsLoaded();
}

function scrollToFocusedHomework() {
  if (data.focusedHomeworkId == null) return;
  document.getElementById("homework")?.scrollIntoView({ behavior: "smooth" });
}

const {
  auditActionLabel: _homeworkAuditActionLabel,
  auditActorName: _homeworkAuditActorName,
  formatMessage: _formatMessage,
  primaryName: _primaryName,
  secondaryName: _secondaryName,
  teacherName: _teacherName,
  yesNo: _yesNo,
} = createSectionDetailDisplayActions({
  getCommonCopy: () => _commonCopy,
  getHomeworkCopy: () => _homeworkCopy,
  getNotAvailable: () => _notAvailable,
  getSectionCopy: () => _sectionCopy,
});

function _fmtDate(value: string | Date | null | undefined) {
  return formatCampusDate(value, _notAvailable, data.locale);
}

function _fmtDateTime(value: string | Date | null | undefined) {
  return formatCampusDateTime(value, _notAvailable, data.locale);
}

$: _copy = data.copy;
$: _sectionCopy = _copy.sectionDetail;
$: _homeworkCopy = _copy.homeworks;
$: _commentsCopy = _copy.comments;
$: _commonCopy = _copy.common;
$: _notAvailable = _sectionCopy.notAvailable;
$: _courseName = _primaryName(data.section.course) || data.section.code;
$: _courseSecondaryName = _secondaryName(data.section.course);
$: _sectionHomeworkLabel = [
  _courseName,
  data.section.code,
  data.section.semester?.nameCn,
]
  .filter(Boolean)
  .join(" · ");
$: _commentTargets = buildSectionDetailCommentTargets(_copy, data.section);
$: calendarUrls = sectionDetailCalendarUrls({
  jwId: data.section.jwId,
  origin: state.origin,
});
$: singleCalendarUrl = calendarUrls.singleCalendarUrl;
$: periodDetailRows = buildSectionPeriodDetailRows(_sectionCopy, data.section);
$: _canWriteHomework = canWriteSectionHomework(state.homeworkViewer);
$: _canManageSelectedHomework = canManageSectionHomework(
  state.homeworkViewer,
  state.selectedHomework,
);
$: sectionCalendarEvents = buildSectionDetailCalendarEvents({
  notAvailable: _notAvailable,
  section: displaySection,
  sectionCopy: _sectionCopy,
});

const {
  cancelEditHomework: _cancelEditHomework,
  closeCreateHomeworkDialog: _closeCreateHomeworkDialog,
  closeSubscribeDialog: _closeSubscribeDialog,
  openCreateHomeworkDialog: _openCreateHomeworkDialog,
  openSubscribeDialog: _openSubscribeDialog,
  semesterDate: _semesterDate,
  startEditHomework: _startEditHomework,
  subscriptionAction: _subscriptionAction,
} = createSectionDetailUiActions({
  getSection: () => displaySection,
  getSelectedHomework: () => state.selectedHomework,
  setCreateHomeworkPublishedAt: set("createHomeworkPublishedAt"),
  setCreateHomeworkSubmissionDueAt: set("createHomeworkSubmissionDueAt"),
  setCreateHomeworkSubmissionStartAt: set("createHomeworkSubmissionStartAt"),
  setEditHomeworkMessage: set("editHomeworkMessage"),
  setEditHomeworkPublishedAt: set("editHomeworkPublishedAt"),
  setEditHomeworkSubmissionDueAt: set("editHomeworkSubmissionDueAt"),
  setEditHomeworkSubmissionStartAt: set("editHomeworkSubmissionStartAt"),
  setEditingHomework: set("editingHomework"),
  setHomeworkMessage: set("homeworkMessage"),
  setShowCreateHomework: set("showCreateHomework"),
  setShowSubscribeDialog: set("showSubscribeDialog"),
  onSuccess: (action) => {
    void loadPersonalData();
    void shellViewer.retry();
    state.showSubscribeDialog = false;
    toast.success(
      action === "subscribe"
        ? _sectionCopy.subscribeSuccess
        : _sectionCopy.unsubscribeSuccess,
    );
  },
  setSubscriptionPendingAction: set("subscriptionPendingAction"),
});

function _closeCalendarDialog() {
  state.isCalendarDialogOpen = false;
}

const {
  clearClipboardTimer: _clearClipboardTimer,
  copyText: _copyText,
  openCalendarDialog: _openCalendarDialog,
} = createSectionCalendarClipboardActions({
  getCopiedMessage: () => _sectionCopy.copied,
  getFailureMessage: () => _sectionCopy.operationFailed,
  setCalendarDialogOpen: set("isCalendarDialogOpen"),
  setClipboardError: set("clipboardError"),
  setClipboardMessage: set("clipboardMessage"),
  setCopiedCalendarTarget: set("copiedCalendarTarget"),
});

const {
  createHomework: _createHomework,
  deleteHomework: _deleteHomework,
  toggleHomeworkCompletion: _toggleHomeworkCompletion,
  updateHomework: _updateHomework,
} = createSectionDetailHomeworkActions({
  cancelEditHomework: _cancelEditHomework,
  closeCreateHomeworkDialog: _closeCreateHomeworkDialog,
  getCreateHomeworkPublishedAt: () => state.createHomeworkPublishedAt,
  getCreateHomeworkSubmissionDueAt: () => state.createHomeworkSubmissionDueAt,
  getCreateHomeworkSubmissionStartAt: () =>
    state.createHomeworkSubmissionStartAt,
  getDeleteHomeworkTarget: () => state.deleteHomeworkTarget,
  getEditHomeworkPublishedAt: () => state.editHomeworkPublishedAt,
  getEditHomeworkSubmissionDueAt: () => state.editHomeworkSubmissionDueAt,
  getEditHomeworkSubmissionStartAt: () => state.editHomeworkSubmissionStartAt,
  getHomeworkCopy: () => _homeworkCopy,
  getHomeworkViewer: () => state.homeworkViewer,
  getHomeworks: () => state.homeworks,
  getSectionId: () => data.section.id,
  getSectionJwId: () => data.section.jwId,
  onSuccess: (action) => {
    const message =
      action === "create"
        ? _homeworkCopy.createSuccess
        : action === "update"
          ? _homeworkCopy.updateSuccess
          : action === "delete"
            ? _homeworkCopy.deleteSuccess
            : action === "complete"
              ? _homeworkCopy.markComplete
              : _homeworkCopy.markIncomplete;
    toast.success(message);
  },
  getSelectedHomework: () => state.selectedHomework,
  setCompletionSaving: set("completionSaving"),
  setDeleteHomeworkTarget: set("deleteHomeworkTarget"),
  setEditHomeworkMessage: set("editHomeworkMessage"),
  setHomeworkAuditLogs: set("homeworkAuditLogs"),
  setHomeworkMessage: set("homeworkMessage"),
  setHomeworkViewer: set("homeworkViewer"),
  setHomeworks: set("homeworks"),
  setSelectedHomework: set("selectedHomework"),
});

function setAuditOpen(open: boolean) {
  state.isHomeworkAuditDialogOpen = open;
  if (open) void loadHomeworkAuditLogs();
}

onMount(() => {
  state.origin = window.location.origin;
  const personal =
    $shellViewer.status === "ready" ? loadPersonalData() : Promise.resolve();
  if ($shellViewer.status !== "ready") {
    personalFailed = $shellViewer.status === "error";
    personalLoading = !personalFailed;
  }
  const initialHash = page.url.hash;
  void (async () => {
    await Promise.all([ensureStreamPanelsLoaded(), personal]);
    await tick();
    if (initialHash !== page.url.hash) return;
    scrollToFocusedHomework();
    if (!data.focusedHomeworkId && sectionTableAnchor(initialHash)) {
      document.getElementById(initialHash.slice(1))?.scrollIntoView();
    }
  })();
  return () => {
    personalAbortController?.abort();
    homeworkDetailRequest += 1;
    homeworkAuditRequest += 1;
    _clearClipboardTimer();
  };
});
let homeworkDialogs: typeof import("./section-homework-dialogs") | null = null;
let CalendarSubscriptionDialog:
  | typeof import("@/features/calendar/components/CalendarSubscriptionDialog.svelte").default
  | null = null;

async function ensureSectionHomeworkDialogs() {
  homeworkDialogs ??= await import("./section-homework-dialogs");
}

async function ensureSectionCalendarDialog() {
  CalendarSubscriptionDialog ??= (
    await import(
      "@/features/calendar/components/CalendarSubscriptionDialog.svelte"
    )
  ).default;
}

$: if (
  state.showCreateHomework ||
  state.selectedHomework ||
  state.deleteHomeworkTarget ||
  state.isHomeworkAuditDialogOpen
) {
  void ensureSectionHomeworkDialogs();
}
$: if (state.isCalendarDialogOpen) {
  void ensureSectionCalendarDialog();
}
$: pageError = personalFailed ? _sectionCopy.operationFailed : streamError;
$: pageContent = {
  descriptionData: panelDescriptionData,
  displaySection,
  periodDetailRows,
  commentTargets: _commentTargets,
  primaryName: _primaryName,
  teacherName: _teacherName,
  yesNo: _yesNo,
  sectionCalendarEvents,
  sectionExamEvents: sectionCalendarEvents.filter(
    (event) => event.kind === "exam",
  ),
  fmtDate: _fmtDate,
  openCalendarDialog: _openCalendarDialog,
  homeworks: state.homeworks,
  fmtDateTime: _fmtDateTime,
  canWriteHomework: personalReady && _canWriteHomework,
  showPersonalStatus,
  showHomeworkSignIn: personalReady && !showPersonalStatus,
  openHomeworkAuditDialog: () => setAuditOpen(true),
  openCreateHomeworkDialog: _openCreateHomeworkDialog,
  setSelectedHomework: selectHomework,
};
</script>

<SectionDetailPageHead
  code={data.section.code}
  courseName={_courseName}
  formatMessage={_formatMessage}
  structuredDataJson={data.structuredDataJson}
  titleTemplate={_copy.metadata.pages.sectionDetail}
/>

<section class="flex min-h-full flex-col lg:h-full lg:min-h-0">
  <div class="grid flex-1 grid-rows-[auto_minmax(0,1fr)_auto] bg-card lg:h-full lg:min-h-0 lg:grid-rows-[auto_minmax(0,1fr)]">
    <div class="page-top-inset detail-frame-gutter border-b bg-card">
      <div class="page-frame page-frame-content">
        <SectionDetailHeader
          courseName={_courseName}
          courseSecondaryName={_courseSecondaryName}
          formError={form?.error}
          onOpenCalendar={_openCalendarDialog}
          onOpenSubscribe={_openSubscribeDialog}
          section={displaySection}
          sectionCopy={_sectionCopy}
          {viewer}
          inlineMobileAction={!showPersonalStatus}
        />
      </div>
      <nav aria-label={_sectionCopy.teachingSection} class="page-frame page-frame-content grid auto-cols-fr grid-flow-col border-t lg:hidden">
        {#each sectionDetailNavigationTabs as tab (tab)}
          <a
            aria-current={activeDetailTab("section", page.url) === tab ? "location" : undefined}
            class="flex min-h-11 min-w-0 items-center justify-center border-b-2 border-transparent px-1 text-center text-sm font-medium text-muted-foreground hover:bg-muted/50 aria-[current=location]:border-primary-text aria-[current=location]:font-semibold aria-[current=location]:text-primary-text"
            href={detailTabHref("section", `/catalog/sections/${displaySection.jwId}`, tab, page.url.search)}
          >{_sectionCopy.routeTabs[tab]}</a>
        {/each}
      </nav>
    </div>

    <div
      class="detail-frame-gutter @container/detail min-w-0 min-h-0 overflow-x-clip py-4 lg:overflow-x-hidden lg:overflow-y-auto"
      aria-busy={pageLoading}
      data-detail-scroll-container
    >
      {#if pageLoading}
        <div
          class="page-frame page-frame-content text-muted-foreground flex items-center justify-center gap-2 px-2 py-6 text-sm"
          role="status"
        >
          <Spinner class="size-4 shrink-0" />
          <span>{data.locale === "zh-cn" ? "加载中..." : "Loading..."}</span>
        </div>
      {/if}

      {#if pageError}
        <Alert.Root class="page-frame page-frame-content mb-6" role="alert" variant="destructive">
          <Alert.Title>{pageError}</Alert.Title>
          <Alert.Description class="flex flex-wrap items-center gap-3">
            <span>{_sectionCopy.pleaseRetry}</span>
            <Button
              size="sm"
              variant="outline"
              onclick={retryStreamPanels}
            >
              {_sectionCopy.pleaseRetry}
            </Button>
          </Alert.Description>
        </Alert.Root>
      {/if}

      <div class="page-frame page-frame-content min-w-0" data-detail-reading-stream>
        {@render content(pageContent)}
      </div>
    </div>

    {#if showPersonalStatus}
    <div class="sticky bottom-0 z-10 bg-background md:hidden">
      <Separator />
      <div class="detail-frame-gutter py-3">
        <SectionDetailPrimaryActions
          onOpenCalendar={_openCalendarDialog}
          onOpenSubscribe={_openSubscribeDialog}
          retired={data.section.retiredAt != null}
          sectionCopy={_sectionCopy}
          stretched
          {viewer}
        />
      </div>
    </div>
    {/if}
  </div>
</section>

{#if homeworkDialogs}
  <svelte:component
    this={homeworkDialogs.CreateHomeworkDialog}
    classSectionJwId={data.section.jwId}
    classStarts={nextHomeworkClassStarts(data.section.schedules ?? [])}
    locale={data.locale}
    semester={state.showCreateHomework ? { start: _semesterDate("start"), end: _semesterDate("end") } : {}}
    close={_closeCreateHomeworkDialog}
    commentsCopy={_commentsCopy}
    createHomework={_createHomework}
    homeworkCopy={_homeworkCopy}
    homeworkMessage={state.homeworkMessage}
    bind:publishedAt={state.createHomeworkPublishedAt}
    sectionLabel={_sectionHomeworkLabel}
    show={state.showCreateHomework}
    bind:submissionDueAt={state.createHomeworkSubmissionDueAt}
    bind:submissionStartAt={state.createHomeworkSubmissionStartAt}
  />

  <svelte:component
    this={homeworkDialogs.HomeworkDetailDialog}
    {showPersonalStatus}
    classSectionJwId={data.section.jwId}
    classStarts={nextHomeworkClassStarts(data.section.schedules ?? [])}

    referenceDate={undefined}
    CommentsPanel={homeworkDialogs.CommentsPanel}
    {_canManageSelectedHomework}
    _canWriteHomework={!personalLoading && !personalFailed && _canWriteHomework}
    _completionSaving={state.completionSaving}
    {_cancelEditHomework}
    {_commentsCopy}
    _editHomeworkMessage={state.editHomeworkMessage}
    bind:_editHomeworkPublishedAt={state.editHomeworkPublishedAt}
    bind:_editHomeworkSubmissionDueAt={state.editHomeworkSubmissionDueAt}
    bind:_editHomeworkSubmissionStartAt={state.editHomeworkSubmissionStartAt}
    _editingHomework={state.editingHomework}
    {_homeworkCopy}
    {_sectionCopy}
    _selectedHomework={state.selectedHomework}
    {_semesterDate}
    _setDeleteHomeworkTarget={set("deleteHomeworkTarget")}
    {_startEditHomework}
    {_toggleHomeworkCompletion}
    {_updateHomework}
    locale={data.locale}
    sectionLabel={_sectionHomeworkLabel}
    sectionJwId={data.section.jwId}
    close={() => {
      state.selectedHomework = null;
      _cancelEditHomework();
    }}
  />

  {#if state.isHomeworkAuditDialogOpen}
    <svelte:component
      this={homeworkDialogs.HomeworkAuditDialog}
      actionLabel={_homeworkAuditActionLabel}
      actorName={_homeworkAuditActorName}
      fmtDateTime={_fmtDateTime}
      formatMessage={_formatMessage}
      homeworkCopy={_homeworkCopy}
      logs={state.homeworkAuditLogs}
      sectionCopy={_sectionCopy}
      setOpen={setAuditOpen}
    />
  {/if}

  {#if state.deleteHomeworkTarget}
    <svelte:component
      this={homeworkDialogs.HomeworkDeleteDialog}
      formatMessage={_formatMessage}
      homeworkCopy={_homeworkCopy}
      onCancel={() => { state.deleteHomeworkTarget = null; }}
      onConfirm={_deleteHomework}
      target={state.deleteHomeworkTarget}
    />
  {/if}
{/if}

{#if CalendarSubscriptionDialog}
  <svelte:component
    this={CalendarSubscriptionDialog}
    clipboardError={state.clipboardError}
    clipboardMessage={state.clipboardMessage}
    close={_closeCalendarDialog}
    copy={_sectionCopy}
    isOpen={state.isCalendarDialogOpen}
    onOpenChange={set("isCalendarDialogOpen")}
    personalScope={{ label: _sectionCopy.subscriptionUrlLabel, description: _sectionCopy.subscriptionUrlDescription, linkLabel: _sectionCopy.subscriptionMissing }}
    showSubscriptionsLink={false}
    urls={[{
      copied: state.copiedCalendarTarget === "single",
      description: _sectionCopy.calendarUrlDescription,
      id: "calendar-url",
      label: _sectionCopy.calendarUrlLabel,
      onCopy: () => _copyText(singleCalendarUrl, "single"),
      value: singleCalendarUrl,
    }]}
  />
{/if}

{#if state.showSubscribeDialog && !personalLoading && !personalFailed && (data.section.retiredAt == null || viewer.isSubscribed)}
  <SectionSubscribeDialog
    close={_closeSubscribeDialog}
    courseName={_courseName}
    isSubscribed={Boolean(viewer.isSubscribed)}
    openCalendar={() => { _closeSubscribeDialog(); state.isCalendarDialogOpen = true; }}
    commonCopy={_commonCopy}
    homeworkCopy={_homeworkCopy}
    sectionCopy={_sectionCopy}
    signedIn={viewer.signedIn === true}
    subscriptionAction={_subscriptionAction}
    subscriptionPendingAction={state.subscriptionPendingAction}
  />
{/if}
