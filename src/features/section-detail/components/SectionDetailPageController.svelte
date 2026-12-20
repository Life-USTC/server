<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onMount, type Snippet, tick, untrack } from "svelte";
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { updateHomeworkCompletion } from "@/features/homeworks/lib/homework-completion-client";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import { detailPageModule } from "@/features/section-detail/lib/detail-page-module.svelte";
import {
  primaryName,
  secondaryName,
  teacherName,
  yesNoLabel,
} from "@/features/section-detail/lib/display";
import { loadSectionHomeworkDetail } from "@/features/section-detail/lib/homeworks";
import { createSectionCalendarClipboardActions } from "@/features/section-detail/lib/section-detail-calendar-clipboard-actions";
import { buildSectionDetailCalendarEvents } from "@/features/section-detail/lib/section-detail-calendar-events";
import { sectionDetailCalendarUrls } from "@/features/section-detail/lib/section-detail-calendar-urls";
import { createSectionDetailControllerDefaultState } from "@/features/section-detail/lib/section-detail-controller-default-state";
import {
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
import {
  applySectionHomeworkCompletion,
  removeSectionHomework,
} from "@/features/section-detail/lib/section-detail-homework-state";
import {
  isSectionDetailTab,
  legacySectionTableTarget,
  sectionDetailNavigationTabs,
  sectionTableAnchor,
} from "@/features/section-detail/lib/section-detail-tab";
import { rememberSectionDetails } from "@/features/section-detail/lib/section-overview-position";
import { fetchSectionPersonalData } from "@/features/section-detail/lib/section-personal-client";
import {
  activeDetailTab,
  detailTabHref,
  legacyDetailDestination,
} from "@/lib/components/shell/detail-navigation";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { formatCampusDate, formatCampusDateTime } from "@/lib/time/campus-date";
import { formatMessage } from "@/shared/lib/format-message";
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
let initialHomeworkId = untrack(() => data.focusedHomeworkId ?? null);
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

async function finishPersonalLoad() {
  const info = document.getElementById("section-info");
  const restore = info && rememberSectionDetails(info);
  personalLoading = false;
  if (!info || !restore) return;
  await tick();
  restore(info);
}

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
      focusedHomeworkId: initialHomeworkId,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    personalViewer = result.viewer;
    model.homeworkViewer = result.homeworkData.viewer;
    model.homeworks = result.homeworkData.homeworks;
    if (initialHomeworkId) {
      model.selectedHomework =
        model.homeworks.find((item) => item.id === initialHomeworkId) ?? null;
      initialHomeworkId = null;
    }
  } catch {
    if (!controller.signal.aborted) personalFailed = true;
  } finally {
    if (!controller.signal.aborted) await finishPersonalLoad();
  }
}

let homeworkDetailRequest = 0;

async function selectHomework(homework: SectionHomework) {
  const requestId = ++homeworkDetailRequest;
  try {
    const detail = await loadSectionHomeworkDetail(
      homework.id,
      sectionCopy.operationFailed,
    );
    if (requestId !== homeworkDetailRequest) return;
    model.selectedHomework = detail;
  } catch {
    if (requestId !== homeworkDetailRequest) return;
    toast.error(sectionCopy.operationFailed);
  }
}

function yesNo(value: boolean | null | undefined) {
  return yesNoLabel(value, {
    fallback: notAvailable,
    no: sectionCopy.no,
    yes: sectionCopy.yes,
  });
}

function fmtDate(value: string | Date | null | undefined) {
  return formatCampusDate(value, notAvailable, data.locale);
}

function fmtDateTime(value: string | Date | null | undefined) {
  return formatCampusDateTime(value, notAvailable, data.locale);
}

const copy = $derived(data.copy);
const sectionCopy = $derived(copy.sectionDetail);
const homeworkCopy = $derived(copy.homeworks);
const commonCopy = $derived(copy.common);
const notAvailable = $derived(sectionCopy.notAvailable);
const courseName = $derived(
  primaryName(data.section.course) || data.section.code,
);
const courseSecondaryName = $derived(secondaryName(data.section.course));
const sectionHomeworkLabel = $derived(
  [
    courseName,
    data.section.code,
    data.section.semester?.nameCn &&
      formatSemesterName(data.locale, data.section.semester.nameCn),
  ]
    .filter(Boolean)
    .join(" · "),
);
const commentTargets = $derived(
  buildSectionDetailCommentTargets(copy, data.section, data.locale),
);
const calendarUrls = $derived(
  sectionDetailCalendarUrls({
    jwId: data.section.jwId,
    origin: model.origin,
  }),
);
const singleCalendarUrl = $derived(calendarUrls.singleCalendarUrl);
const periodDetailRows = $derived(
  buildSectionPeriodDetailRows(sectionCopy, data.section),
);
const canWriteHomework = $derived(
  canWriteSectionHomework(model.homeworkViewer),
);
const canManageSelectedHomework = $derived(
  canManageSectionHomework(model.homeworkViewer, model.selectedHomework),
);
const sectionCalendarEvents = $derived(
  buildSectionDetailCalendarEvents({
    notAvailable,
    section: data.section,
    sectionCopy,
  }),
);

function openSubscribeDialog() {
  model.showSubscribeDialog = true;
}

function closeSubscribeDialog() {
  model.showSubscribeDialog = false;
}

function subscriptionChanged(action: "subscribe" | "unsubscribe" | "role") {
  closeSubscribeDialog();
  void loadPersonalData();
  void shellViewer.retry();
  if (action === "subscribe") {
    const href = `/catalog/sections/${data.section.jwId}?subscribe=1`;
    toast.success(
      formatMessage(sectionCopy.favoriteAddedTitle, { name: courseName }),
      {
        description: sectionCopy.favoriteRolePrompt,
        action: {
          label: sectionCopy.subscriptions.manageSubscription,
          href,
          onAction: (event) => {
            // The identical deep link can already be in the address bar.
            if (
              page.url.pathname + page.url.search === href &&
              event instanceof MouseEvent &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.shiftKey
            ) {
              event.preventDefault();
              window.location.assign(href);
            }
          },
        },
      },
    );
  } else if (action === "unsubscribe") {
    toast.success(sectionCopy.unsubscribeSuccess);
  }
}

function closeCalendarDialog() {
  model.isCalendarDialogOpen = false;
}

const { clearClipboardTimer, copyText, openCalendarDialog } =
  createSectionCalendarClipboardActions({
    getCopiedMessage: () => sectionCopy.copied,
    getFailureMessage: () => sectionCopy.operationFailed,
    setCalendarDialogOpen: set("isCalendarDialogOpen"),
    setClipboardError: set("clipboardError"),
    setClipboardMessage: set("clipboardMessage"),
    setCopiedCalendarTarget: set("copiedCalendarTarget"),
  });

function homeworkSaved(saved: SectionHomework) {
  if (model.selectedHomework?.id === saved.id) model.selectedHomework = saved;
  // Only the list read provides the plain-text previews and canonical deadline order.
  const index = model.homeworks.findIndex((item) => item.id === saved.id);
  if (index < 0) model.homeworks.push(saved);
  else model.homeworks[index] = saved;
  void loadPersonalData();
}

function homeworkDeleted(deletedId: string) {
  const { homeworks, selectedHomework } = removeSectionHomework({
    deletedId,
    homeworks: model.homeworks,
    selectedHomework: model.selectedHomework,
  });
  model.homeworks = homeworks;
  model.selectedHomework = selectedHomework;
  toast.success(homeworkCopy.deleteSuccess);
}

async function toggleHomeworkCompletion(homework: SectionHomework) {
  if (model.completionSaving) return;
  model.completionSaving = true;
  try {
    const result = await updateHomeworkCompletion({
      completed: !homework.completion,
      fallbackMessage: homeworkCopy.completionFailed,
      homeworkId: homework.id,
    });
    const next = applySectionHomeworkCompletion({
      homeworkId: homework.id,
      homeworks: model.homeworks,
      result,
      selectedHomework: model.selectedHomework,
    });
    model.homeworks = next.homeworks;
    model.selectedHomework = next.selectedHomework;
    toast.success(
      result.completed
        ? homeworkCopy.markComplete
        : homeworkCopy.markIncomplete,
    );
  } catch {
    toast.error(homeworkCopy.completionFailed);
  } finally {
    model.completionSaving = false;
  }
}

onMount(() => {
  if (legacyDetailDestination("section", page.url)) return;
  model.origin = window.location.origin;
  const personal =
    $shellViewer.status === "ready" ? loadPersonalData() : Promise.resolve();
  if ($shellViewer.status !== "ready") {
    personalFailed = $shellViewer.status === "error";
    personalLoading = !personalFailed;
  }
  // Assignments move the tables below the timeline. Realign an incoming link
  // once, unless the reader has already started navigating the page.
  const hash = page.url.hash;
  const anchor = data.focusedHomeworkId
    ? "homework"
    : (legacySectionTableTarget(page.url) ?? hash.slice(1));
  const pendingScroll = new AbortController();
  const cancelScroll = () => pendingScroll.abort();
  if (sectionTableAnchor(hash) || isSectionDetailTab(anchor)) {
    for (const event of ["wheel", "touchmove", "pointerdown", "keydown"]) {
      window.addEventListener(event, cancelScroll, {
        capture: true,
        passive: true,
        signal: pendingScroll.signal,
      });
    }
    void (async () => {
      await personal;
      await tick();
      if (pendingScroll.signal.aborted) return;
      cancelScroll();
      if (hash !== page.url.hash) return;
      document.getElementById(anchor)?.scrollIntoView({
        behavior: data.focusedHomeworkId ? "smooth" : "auto",
      });
    })();
  }
  return () => {
    cancelScroll();
    personalAbortController?.abort();
    homeworkDetailRequest += 1;
    clearClipboardTimer();
  };
});

const homeworkModule = detailPageModule(
  () => import("./section-homework-dialogs"),
  () =>
    Boolean(
      model.showCreateHomework ||
        model.selectedHomework ||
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

const pageContent = $derived({
  descriptionData: data.descriptionData,
  displaySection: data.section,
  personalReady,
  personalLoading,
  periodDetailRows,
  commentTargets,
  primaryName,
  teacherName,
  yesNo,
  sectionCalendarEvents,
  sectionExamEvents: sectionCalendarEvents.filter(
    (event) => event.kind === "exam",
  ),
  fmtDate,
  openCalendarDialog,
  homeworks: model.homeworks,
  fmtDateTime,
  canWriteHomework: personalReady && canWriteHomework,
  showPersonalStatus,
  showHomeworkSignIn: personalReady && !showPersonalStatus,
  openHomeworkAuditDialog: () => {
    model.isHomeworkAuditDialogOpen = true;
  },
  openCreateHomeworkDialog: () => {
    model.showCreateHomework = true;
  },
  setSelectedHomework: selectHomework,
});
</script>

<section class="flex min-h-full flex-col lg:h-full lg:min-h-0">
  <div class="grid flex-1 grid-rows-[auto_minmax(0,1fr)_auto] bg-card lg:h-full lg:min-h-0 lg:grid-rows-[auto_minmax(0,1fr)]">
    <div class="page-top-inset detail-frame-gutter @container/section-header border-b bg-card">
      <div class="page-frame page-frame-content">
        <SectionDetailHeader
          {courseName}
          {courseSecondaryName}
          formError={form?.error}
          onOpenCalendar={openCalendarDialog}
          onOpenSubscribe={openSubscribeDialog}
          section={data.section}
          {sectionCopy}
          {viewer}
          inlineMobileAction={!showPersonalStatus}
        />
      </div>
      <nav aria-label={sectionCopy.teachingSection} data-local-navigation class="page-frame page-frame-content grid grid-cols-2 border-t @xs/section-header:grid-cols-4 lg:flex lg:gap-5">
        {#each sectionDetailNavigationTabs as tab (tab)}
          <a
            data-detail-page={tab}
            aria-current={activeDetailTab("section", page.url) === tab ? "location" : undefined}
            class="flex min-h-11 min-w-0 items-center justify-center border-b-2 border-transparent px-1 text-center text-sm font-medium text-muted-foreground [overflow-wrap:anywhere] hover:bg-muted/50 aria-[current=location]:border-primary-text aria-[current=location]:font-semibold aria-[current=location]:text-primary-text"
            href={detailTabHref("section", `/catalog/sections/${data.section.jwId}`, tab, page.url.search)}
          >{sectionCopy.routeTabs[tab]}</a>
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
          <Alert.Title>{sectionCopy.personalLoadFailed}</Alert.Title>
          <Alert.Description>
            <Button
              size="sm"
              variant="outline"
              onclick={loadPersonalData}
            >
              {copy.comments.retry}
            </Button>
          </Alert.Description>
        </Alert.Root>
      {/if}

      {#each [homeworkModule, calendarModule] as dialog (dialog)}
        {#if dialog.failed}
          <LazyModuleStatus failed heading={sectionCopy.agendaTitle} loadFailed={sectionCopy.operationFailed} retry={copy.comments.retry} onRetry={dialog.retry} />
        {/if}
      {/each}
      <div class="page-frame page-frame-content min-w-0" data-detail-reading-stream>
        {@render content(pageContent)}
      </div>
    </div>

    {#if showPersonalStatus}
    <div class="sticky bottom-0 z-10 bg-background md:hidden">
      <Separator />
      <div class="detail-frame-gutter grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 py-3">
        <SaveButton type="section" id={data.section.jwId} name={courseName} />
        <SectionDetailPrimaryActions
          onOpenCalendar={openCalendarDialog}
          onOpenSubscribe={openSubscribeDialog}
          retired={data.section.retiredAt != null}
          {sectionCopy}
          stretched
          {viewer}
        />
      </div>
    </div>
    {/if}
  </div>
</section>

{#if homeworkDialogs}
  {#if model.showCreateHomework && personalReady && canWriteHomework && model.homeworkViewer.userId}
    <homeworkDialogs.HomeworkEditor
      section={data.section}
      sectionLabel={sectionHomeworkLabel}
      locale={data.locale}
      viewerId={model.homeworkViewer.userId}
      {copy}
      onClose={() => { model.showCreateHomework = false; }}
      onSaved={homeworkSaved}
    />
  {/if}

  {#if model.selectedHomework}
    {#key model.selectedHomework.id}
      <homeworkDialogs.HomeworkDetailDialog
        homework={model.selectedHomework}
        section={data.section}
        sectionLabel={sectionHomeworkLabel}
        locale={data.locale}
        {copy}
        {showPersonalStatus}
        viewerId={model.homeworkViewer.userId ?? null}
        canWrite={personalReady && canWriteHomework}
        canDelete={personalReady && canManageSelectedHomework}
        completionSaving={model.completionSaving}
        onClose={() => { model.selectedHomework = null; }}
        onToggleCompletion={toggleHomeworkCompletion}
        onUpdated={homeworkSaved}
        onDeleted={homeworkDeleted}
      />
    {/key}
  {/if}

  {#if model.isHomeworkAuditDialogOpen}
    <homeworkDialogs.HomeworkAuditDialog
      {copy}
      {fmtDateTime}
      homeworks={model.homeworks}
      section={data.section}
      setOpen={set("isHomeworkAuditDialogOpen")}
    />
  {/if}

{/if}

{#if CalendarSubscriptionDialog}
  <CalendarSubscriptionDialog
    clipboardError={model.clipboardError}
    clipboardMessage={model.clipboardMessage}
    close={closeCalendarDialog}
    copy={sectionCopy}
    isOpen={model.isCalendarDialogOpen}
    onOpenChange={set("isCalendarDialogOpen")}
    personalScope={{ label: sectionCopy.subscriptionUrlLabel, description: sectionCopy.subscriptionUrlDescription, linkLabel: sectionCopy.subscriptionMissing }}
    showSubscriptionsLink={false}
    urls={[{
      copied: model.copiedCalendarTarget === "single",
      description: sectionCopy.calendarUrlDescription,
      id: "calendar-url",
      label: sectionCopy.calendarUrlLabel,
      onCopy: () => copyText(singleCalendarUrl, "single"),
      value: singleCalendarUrl,
    }]}
  />
{/if}

{#if model.showSubscribeDialog && personalReady && (data.section.retiredAt == null || viewer.isSubscribed)}
  <SectionSubscribeDialog
    close={closeSubscribeDialog}
    {courseName}
    isSubscribed={Boolean(viewer.isSubscribed)}
    subscriptionKind={viewer.subscriptionKind}
    jwId={Number(data.section.jwId)}
    openCalendar={() => { closeSubscribeDialog(); model.isCalendarDialogOpen = true; }}
    {commonCopy}
    {homeworkCopy}
    {sectionCopy}
    signedIn={viewer.signedIn === true}
    onSuccess={subscriptionChanged}
  />
{/if}
