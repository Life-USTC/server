<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onMount, type Snippet, tick, untrack } from "svelte";
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { nextHomeworkClassStarts } from "@/features/homeworks/lib/homework-due-shortcuts";
import SectionDetailPageHead from "@/features/section-detail/components/SectionDetailPageHead.svelte";
import { detailPageModule } from "@/features/section-detail/lib/detail-page-module.svelte";
import {
  formatMessage,
  homeworkAuditActionLabel,
  primaryName,
  secondaryName,
  teacherName,
  yesNoLabel,
} from "@/features/section-detail/lib/display";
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
} from "@/features/section-detail/lib/section-detail-controller-types";
import {
  buildSectionDetailCommentTargets,
  buildSectionPeriodDetailRows,
  canManageSectionHomework,
  canWriteSectionHomework,
} from "@/features/section-detail/lib/section-detail-derived-state";
import { createSectionDetailHomeworkActions } from "@/features/section-detail/lib/section-detail-homework-actions";
import {
  sectionDetailNavigationTabs,
  sectionTableAnchor,
} from "@/features/section-detail/lib/section-detail-tab";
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

let {
  content,
  data,
  form,
}: {
  content: Snippet<[typeof pageContent]>;
  data: SectionDetailPageData;
  form: SectionDetailActionData;
} = $props();

// SectionDetailRoute remounts this controller for every section or viewer change.
const model = $state(
  createSectionDetailControllerDefaultState(untrack(() => data)),
);

function set<K extends keyof typeof model>(key: K) {
  return (value: (typeof model)[K]) => {
    model[key] = value;
  };
}

const shellViewer = getShellViewer();
let personalLoading = $state(true);
let personalFailed = $state(false);
let personalAbortController: AbortController | null = null;
let personalViewer = $state<SectionDetailPageData["viewer"]>({
  signedIn: false,
  isSubscribed: false,
});
const viewer = $derived({
  ...personalViewer,
  loading: personalLoading,
  failed: personalFailed,
});
const personalReady = $derived(!personalLoading && !personalFailed);
const showPersonalStatus = $derived(personalReady && viewer.signedIn === true);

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
    model.homeworkViewer = result.homeworkData.viewer;
    model.homeworks = result.homeworkData.homeworks;
    model.homeworkAuditLogs = result.homeworkData.auditLogs;
    syncFocusedHomework(model.homeworks);
  } catch {
    if (!controller.signal.aborted) personalFailed = true;
  } finally {
    if (!controller.signal.aborted) personalLoading = false;
  }
}

function syncFocusedHomework(homeworks: SectionHomework[]) {
  if (data.focusedHomeworkId == null) return;
  const focused = homeworks.find(
    (homework) => homework.id === data.focusedHomeworkId,
  );
  if (focused) {
    model.selectedHomework = focused;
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
    model.homeworkAuditLogs = detail.auditLogs;
    model.selectedHomework = scopedHomework;
  } catch (error) {
    if (requestId !== homeworkDetailRequest) return;
    model.homeworkMessage =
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
    if (requestId !== homeworkAuditRequest || !model.isHomeworkAuditDialogOpen)
      return;
    model.homeworkAuditLogs = auditLogs;
  } catch (error) {
    if (requestId !== homeworkAuditRequest || !model.isHomeworkAuditDialogOpen)
      return;
    model.homeworkMessage =
      error instanceof Error ? error.message : _sectionCopy.operationFailed;
  }
}

function scrollToFocusedHomework() {
  if (data.focusedHomeworkId == null) return;
  document.getElementById("homework")?.scrollIntoView({ behavior: "smooth" });
}

function auditActionLabel(action: string) {
  return homeworkAuditActionLabel(action, {
    created: _homeworkCopy.auditCreated,
    updated: _homeworkCopy.auditUpdated,
    deleted: _homeworkCopy.auditDeleted,
  });
}

function auditActorName(log: HomeworkAuditLog) {
  return log.actor?.name ?? log.actor?.username ?? _commonCopy.unknown;
}

function yesNo(value: boolean | null | undefined) {
  return yesNoLabel(value, {
    fallback: _notAvailable,
    no: _sectionCopy.no,
    yes: _sectionCopy.yes,
  });
}

function _fmtDate(value: string | Date | null | undefined) {
  return formatCampusDate(value, _notAvailable, data.locale);
}

function _fmtDateTime(value: string | Date | null | undefined) {
  return formatCampusDateTime(value, _notAvailable, data.locale);
}

const _copy = $derived(data.copy);
const _sectionCopy = $derived(_copy.sectionDetail);
const _homeworkCopy = $derived(_copy.homeworks);
const _commentsCopy = $derived(_copy.comments);
const _commonCopy = $derived(_copy.common);
const _notAvailable = $derived(_sectionCopy.notAvailable);
const _courseName = $derived(
  primaryName(data.section.course) || data.section.code,
);
const _courseSecondaryName = $derived(secondaryName(data.section.course));
const _sectionHomeworkLabel = $derived(
  [_courseName, data.section.code, data.section.semester?.nameCn]
    .filter(Boolean)
    .join(" · "),
);
const _commentTargets = $derived(
  buildSectionDetailCommentTargets(_copy, data.section),
);
const calendarUrls = $derived(
  sectionDetailCalendarUrls({
    jwId: data.section.jwId,
    origin: model.origin,
  }),
);
const singleCalendarUrl = $derived(calendarUrls.singleCalendarUrl);
const periodDetailRows = $derived(
  buildSectionPeriodDetailRows(_sectionCopy, data.section),
);
const _canWriteHomework = $derived(
  canWriteSectionHomework(model.homeworkViewer),
);
const _canManageSelectedHomework = $derived(
  canManageSectionHomework(model.homeworkViewer, model.selectedHomework),
);
const sectionCalendarEvents = $derived(
  buildSectionDetailCalendarEvents({
    notAvailable: _notAvailable,
    section: data.section,
    sectionCopy: _sectionCopy,
  }),
);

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
  getSection: () => data.section,
  getSelectedHomework: () => model.selectedHomework,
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
    model.showSubscribeDialog = false;
    toast.success(
      action === "subscribe"
        ? _sectionCopy.subscribeSuccess
        : _sectionCopy.unsubscribeSuccess,
    );
  },
  setSubscriptionPendingAction: set("subscriptionPendingAction"),
});

function _closeCalendarDialog() {
  model.isCalendarDialogOpen = false;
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
  getCreateHomeworkPublishedAt: () => model.createHomeworkPublishedAt,
  getCreateHomeworkSubmissionDueAt: () => model.createHomeworkSubmissionDueAt,
  getCreateHomeworkSubmissionStartAt: () =>
    model.createHomeworkSubmissionStartAt,
  getDeleteHomeworkTarget: () => model.deleteHomeworkTarget,
  getEditHomeworkPublishedAt: () => model.editHomeworkPublishedAt,
  getEditHomeworkSubmissionDueAt: () => model.editHomeworkSubmissionDueAt,
  getEditHomeworkSubmissionStartAt: () => model.editHomeworkSubmissionStartAt,
  getHomeworkCopy: () => _homeworkCopy,
  getHomeworkViewer: () => model.homeworkViewer,
  getHomeworks: () => model.homeworks,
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
  getSelectedHomework: () => model.selectedHomework,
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
  model.isHomeworkAuditDialogOpen = open;
  if (open) void loadHomeworkAuditLogs();
}

onMount(() => {
  model.origin = window.location.origin;
  const personal =
    $shellViewer.status === "ready" ? loadPersonalData() : Promise.resolve();
  if ($shellViewer.status !== "ready") {
    personalFailed = $shellViewer.status === "error";
    personalLoading = !personalFailed;
  }
  const initialHash = page.url.hash;
  let disposed = false;
  void (async () => {
    await personal;
    await tick();
    if (disposed || initialHash !== page.url.hash) return;
    scrollToFocusedHomework();
    if (!data.focusedHomeworkId && sectionTableAnchor(initialHash)) {
      document.getElementById(initialHash.slice(1))?.scrollIntoView();
    }
  })();
  return () => {
    disposed = true;
    personalAbortController?.abort();
    homeworkDetailRequest += 1;
    homeworkAuditRequest += 1;
    _clearClipboardTimer();
  };
});

const homeworkModule = detailPageModule(
  () => import("./section-homework-dialogs"),
  () =>
    Boolean(
      model.showCreateHomework ||
        model.selectedHomework ||
        model.deleteHomeworkTarget ||
        model.isHomeworkAuditDialogOpen,
    ),
);
const calendarModule = detailPageModule(
  async () =>
    (
      await import(
        "@/features/calendar/components/CalendarSubscriptionDialog.svelte"
      )
    ).default,
  () => model.isCalendarDialogOpen,
);
const homeworkDialogs = $derived(homeworkModule.component);
const CalendarSubscriptionDialog = $derived(calendarModule.component);
const classStarts = $derived(nextHomeworkClassStarts(data.section.schedules));

const pageContent = $derived({
  descriptionData: data.descriptionData,
  displaySection: data.section,
  personalReady,
  personalLoading,
  periodDetailRows,
  commentTargets: _commentTargets,
  primaryName,
  teacherName,
  yesNo,
  sectionCalendarEvents,
  sectionExamEvents: sectionCalendarEvents.filter(
    (event) => event.kind === "exam",
  ),
  fmtDate: _fmtDate,
  openCalendarDialog: _openCalendarDialog,
  homeworks: model.homeworks,
  fmtDateTime: _fmtDateTime,
  canWriteHomework: personalReady && _canWriteHomework,
  showPersonalStatus,
  showHomeworkSignIn: personalReady && !showPersonalStatus,
  openHomeworkAuditDialog: () => setAuditOpen(true),
  openCreateHomeworkDialog: _openCreateHomeworkDialog,
  setSelectedHomework: selectHomework,
});
</script>

<SectionDetailPageHead
  code={data.section.code}
  courseName={_courseName}
  {formatMessage}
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
          section={data.section}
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
            href={detailTabHref("section", `/catalog/sections/${data.section.jwId}`, tab, page.url.search)}
          >{_sectionCopy.routeTabs[tab]}</a>
        {/each}
      </nav>
    </div>

    <div
      class="detail-frame-gutter @container/detail min-w-0 min-h-0 overflow-x-clip py-4 lg:overflow-x-hidden lg:overflow-y-auto"
      aria-busy={personalLoading}
      data-detail-scroll-container
    >
      {#if personalFailed}
        <Alert.Root class="page-frame page-frame-content mb-6" role="alert" variant="destructive">
          <Alert.Title>{_sectionCopy.operationFailed}</Alert.Title>
          <Alert.Description class="flex flex-wrap items-center gap-3">
            <span>{_sectionCopy.pleaseRetry}</span>
            <Button
              size="sm"
              variant="outline"
              onclick={loadPersonalData}
            >
              {_sectionCopy.pleaseRetry}
            </Button>
          </Alert.Description>
        </Alert.Root>
      {/if}

      {#each [homeworkModule, calendarModule] as dialog (dialog)}
        {#if dialog.failed}
          <LazyModuleStatus failed heading={_sectionCopy.agendaTitle} loadFailed={_sectionCopy.operationFailed} retry={_copy.comments.retry} onRetry={dialog.retry} />
        {/if}
      {/each}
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
  <homeworkDialogs.CreateHomeworkDialog
    classSectionJwId={data.section.jwId}
    {classStarts}
    locale={data.locale}
    semester={model.showCreateHomework ? { start: _semesterDate("start"), end: _semesterDate("end") } : {}}
    close={_closeCreateHomeworkDialog}
    commentsCopy={_commentsCopy}
    createHomework={_createHomework}
    homeworkCopy={_homeworkCopy}
    homeworkMessage={model.homeworkMessage}
    bind:publishedAt={model.createHomeworkPublishedAt}
    sectionLabel={_sectionHomeworkLabel}
    show={model.showCreateHomework}
    bind:submissionDueAt={model.createHomeworkSubmissionDueAt}
    bind:submissionStartAt={model.createHomeworkSubmissionStartAt}
  />

  <homeworkDialogs.HomeworkDetailDialog
    {showPersonalStatus}
    classSectionJwId={data.section.jwId}
    {classStarts}

    CommentsPanel={homeworkDialogs.CommentsPanel}
    {_canManageSelectedHomework}
    _canWriteHomework={personalReady && _canWriteHomework}
    _completionSaving={model.completionSaving}
    {_cancelEditHomework}
    {_commentsCopy}
    _editHomeworkMessage={model.editHomeworkMessage}
    bind:_editHomeworkPublishedAt={model.editHomeworkPublishedAt}
    bind:_editHomeworkSubmissionDueAt={model.editHomeworkSubmissionDueAt}
    bind:_editHomeworkSubmissionStartAt={model.editHomeworkSubmissionStartAt}
    _editingHomework={model.editingHomework}
    {_homeworkCopy}
    {_sectionCopy}
    _selectedHomework={model.selectedHomework}
    {_semesterDate}
    _setDeleteHomeworkTarget={set("deleteHomeworkTarget")}
    {_startEditHomework}
    {_toggleHomeworkCompletion}
    {_updateHomework}
    locale={data.locale}
    sectionLabel={_sectionHomeworkLabel}
    sectionJwId={data.section.jwId}
    close={() => {
      model.selectedHomework = null;
      _cancelEditHomework();
    }}
  />

  {#if model.isHomeworkAuditDialogOpen}
    <homeworkDialogs.HomeworkAuditDialog
      actionLabel={auditActionLabel}
      actorName={auditActorName}
      fmtDateTime={_fmtDateTime}
      {formatMessage}
      homeworkCopy={_homeworkCopy}
      logs={model.homeworkAuditLogs}
      sectionCopy={_sectionCopy}
      setOpen={setAuditOpen}
    />
  {/if}

  {#if model.deleteHomeworkTarget}
    <homeworkDialogs.HomeworkDeleteDialog
      {formatMessage}
      homeworkCopy={_homeworkCopy}
      onCancel={() => { model.deleteHomeworkTarget = null; }}
      onConfirm={_deleteHomework}
      target={model.deleteHomeworkTarget}
    />
  {/if}
{/if}

{#if CalendarSubscriptionDialog}
  <CalendarSubscriptionDialog
    clipboardError={model.clipboardError}
    clipboardMessage={model.clipboardMessage}
    close={_closeCalendarDialog}
    copy={_sectionCopy}
    isOpen={model.isCalendarDialogOpen}
    onOpenChange={set("isCalendarDialogOpen")}
    personalScope={{ label: _sectionCopy.subscriptionUrlLabel, description: _sectionCopy.subscriptionUrlDescription, linkLabel: _sectionCopy.subscriptionMissing }}
    showSubscriptionsLink={false}
    urls={[{
      copied: model.copiedCalendarTarget === "single",
      description: _sectionCopy.calendarUrlDescription,
      id: "calendar-url",
      label: _sectionCopy.calendarUrlLabel,
      onCopy: () => _copyText(singleCalendarUrl, "single"),
      value: singleCalendarUrl,
    }]}
  />
{/if}

{#if model.showSubscribeDialog && personalReady && (data.section.retiredAt == null || viewer.isSubscribed)}
  <SectionSubscribeDialog
    close={_closeSubscribeDialog}
    courseName={_courseName}
    isSubscribed={Boolean(viewer.isSubscribed)}
    openCalendar={() => { _closeSubscribeDialog(); model.isCalendarDialogOpen = true; }}
    commonCopy={_commonCopy}
    homeworkCopy={_homeworkCopy}
    sectionCopy={_sectionCopy}
    signedIn={viewer.signedIn === true}
    subscriptionAction={_subscriptionAction}
    subscriptionPendingAction={model.subscriptionPendingAction}
  />
{/if}
