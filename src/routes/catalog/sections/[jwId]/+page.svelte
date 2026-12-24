<script lang="ts">
import CalendarPlusIcon from "@lucide/svelte/icons/calendar-plus";
import ChartIcon from "@lucide/svelte/icons/chart-no-axes-column";
import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
import FileIcon from "@lucide/svelte/icons/file-text";
import LogInIcon from "@lucide/svelte/icons/log-in";
import MessagesIcon from "@lucide/svelte/icons/messages-square";
import PlusIcon from "@lucide/svelte/icons/plus";
import { onMount, tick } from "svelte";
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import SignInButton from "#lib/components/SignInButton.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import LocalNavigation from "#lib/components/shell/LocalNavigation.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import { modelIcons } from "#lib/model-icons.js";
import CatalogDetailHead from "@/features/catalog/components/CatalogDetailHead.svelte";
import OfficialAcademicProfile from "@/features/catalog/components/OfficialAcademicProfile.svelte";
import LazyDescriptionCard from "@/features/descriptions/components/LazyDescriptionCard.svelte";
import SectionAgenda from "@/features/section-detail/components/SectionAgenda.svelte";
import SectionBasicInfoAdminClasses from "@/features/section-detail/components/SectionBasicInfoAdminClasses.svelte";
import SectionBasicInfoDetails from "@/features/section-detail/components/SectionBasicInfoDetails.svelte";
import SectionBasicInfoRelatedSections from "@/features/section-detail/components/SectionBasicInfoRelatedSections.svelte";
import SectionCalendarTab from "@/features/section-detail/components/SectionCalendarTab.svelte";
import SectionDetailPageController from "@/features/section-detail/components/SectionDetailPageController.svelte";
import SectionExamSection from "@/features/section-detail/components/SectionExamSection.svelte";
import SectionHomeworkListView from "@/features/section-detail/components/SectionHomeworkListView.svelte";
import SectionTeachersCard from "@/features/section-detail/components/SectionTeachersCard.svelte";
import { detailPageModule } from "@/features/section-detail/lib/detail-page-module.svelte";
import { sectionDetailCalendarUrls } from "@/features/section-detail/lib/section-detail-calendar-urls";
import { sectionIntroductionFacts } from "@/features/section-detail/lib/section-introduction-facts";
import { rememberSectionDetails } from "@/features/section-detail/lib/section-overview-position";
import { legacyDetailDestination } from "@/lib/components/shell/detail-navigation";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { beforeNavigate } from "$app/navigation";
import { page } from "$app/state";
import type { ActionData, PageData } from "./$types";

let { data, form }: { data: PageData; form: ActionData } = $props();
const sectionCopy = $derived(data.copy.sectionDetail);
const commonCopy = $derived(data.copy.common);
const homeworkCopy = $derived(data.copy.homeworks);
const roomMapCopy = $derived(data.copy.roomMap);
const notAvailable = $derived(sectionCopy.notAvailable);
const shellCopy = getShellCopy();
const views = $derived.by(() => {
  const root = `/catalog/sections/${data.section.jwId}`;
  const labels = sectionCopy.tabs;
  const exams = {
    id: "exams",
    icon: modelIcons.exam,
    label: labels.exams,
    href: `${root}?panel=exams`,
    badge: data.section.examCount,
  };
  return [
    { id: "all", icon: FileIcon, label: labels.all, href: root },
    ...(exams.badge ? [exams] : []),
    {
      id: "schedule",
      icon: modelIcons.calendar,
      label: labels.schedule,
      href: `${root}?panel=schedule`,
    },
    {
      id: "homework",
      icon: modelIcons.homework,
      label: labels.homeworks,
      href: `${root}?panel=homework`,
    },
    ...(exams.badge ? [] : [exams]),
    {
      id: "comments",
      icon: MessagesIcon,
      label: labels.comments,
      href: `${root}?panel=comments`,
    },
    {
      id: "info",
      icon: ChartIcon,
      label: sectionCopy.basicInfo,
      href: `${root}?panel=info`,
    },
  ];
});
const selected = $derived(
  views.find((item) => item.id === page.url.searchParams.get("panel")) ??
    views[0],
);
const panel = $derived(selected.id);
const overview = $derived(panel === "all");

const compactActionClass = "max-[449px]:size-11 max-[449px]:p-0";

const shellViewer = getShellViewer();
// The public link stays usable while the viewer-specific controller remounts.
let origin = $state("");
let calendarOpen = $state(false);
onMount(() => {
  origin = window.location.origin;
});
beforeNavigate(() => {
  calendarOpen = false;
});
function openCalendarDialog() {
  calendarOpen = true;
}
const calendarModule = detailPageModule(
  async () =>
    (
      await import(
        "@/features/calendar/components/CalendarSubscriptionDialog.svelte"
      )
    ).default,
  () => calendarOpen,
);
const CalendarSubscriptionDialog = $derived(calendarModule.component);
const calendarUrls = $derived(
  sectionDetailCalendarUrls({ jwId: data.section.jwId, origin }),
);

let visibleCommentsSection = $state<number | null>(null);
const commentsVisible = $derived(visibleCommentsSection === data.section.id);
const commentsModule = detailPageModule(
  async () =>
    (await import("@/features/comments/components/CommentsPanel.svelte"))
      .default,
  () => commentsVisible,
);
const CommentsPanel = $derived(
  commentsVisible ? commentsModule.component : null,
);

const controllerKey = $derived(
  `${data.section.id}:${data.focusedHomeworkId ?? ""}:${data.showSubscribeDialog}:${$shellViewer.status}:${$shellViewer.viewer?.id ?? ""}`,
);
let sectionInfo = $state<HTMLElement>();

// Native disclosures can already be open when the viewer-specific controller remounts.
$effect.pre(() => {
  const key = controllerKey;
  const previous = sectionInfo;
  if (!previous || previous.dataset.sectionId !== String(data.section.id))
    return;
  const restore = rememberSectionDetails(previous);
  if (!restore) return;
  void tick().then(() => {
    if (controllerKey === key && sectionInfo && sectionInfo !== previous) {
      restore(sectionInfo);
    }
  });
});

function observeComments(sectionId: number) {
  return (node: HTMLElement) => {
    const hasCommentTarget = () =>
      location.hash === "#comments" ||
      (location.hash.startsWith("#comment-") &&
        !page.url.searchParams.has("homeworkId"));
    if (legacyDetailDestination("section", page.url)) return;
    if (hasCommentTarget() || typeof IntersectionObserver === "undefined") {
      visibleCommentsSection = sectionId;
      return;
    }
    const activate = () => {
      visibleCommentsSection = sectionId;
      observer.disconnect();
      window.removeEventListener("hashchange", onHashChange);
    };
    const onHashChange = () => {
      if (hasCommentTarget()) activate();
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) activate();
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", onHashChange);
    };
  };
}
</script>

<CatalogDetailHead title={overview ? data.socialMetadata.title : `${selected.label} · ${data.socialMetadata.title}`} structuredDataJson={data.structuredDataJson} />

{#key controllerKey}
<SectionDetailPageController {data} {form} {openCalendarDialog}>
  {#snippet navigation()}
    <LocalNavigation links={views} label={shellCopy().shell.detailNavigation.label} currentId={panel} />
  {/snippet}
  {#snippet content({ descriptionData, primaryName, displaySection, yesNo, teacherName, periodDetailRows, commentTargets, sectionCalendarEvents, sectionExamEvents, homeworks, personalLoading, personalReady, showPersonalStatus, showHomeworkSignIn, fmtDate, fmtDateTime, canWriteHomework, openHomeworkAuditDialog, openCreateHomeworkDialog, setSelectedHomework })}
    {@const facts = sectionIntroductionFacts(displaySection, data.officialProfile, primaryName, notAvailable)}
    {#snippet homeworkActions()}
      {#if showPersonalStatus}
        <Button variant="outline" class={compactActionClass} title={homeworkCopy.auditTitle} onclick={openHomeworkAuditDialog}>
          <ClipboardListIcon aria-hidden="true" class="min-[450px]:hidden" />
          <span class="max-[449px]:sr-only">{homeworkCopy.auditTitle}</span>
        </Button>
      {/if}
      {#if canWriteHomework}
        <Button class={compactActionClass} title={homeworkCopy.showCreate} onclick={openCreateHomeworkDialog}>
          <PlusIcon aria-hidden="true" class="min-[450px]:hidden" />
          <span class="max-[449px]:sr-only">{homeworkCopy.showCreate}</span>
        </Button>
      {:else if showHomeworkSignIn}
        <SignInButton variant="outline" class={compactActionClass} title={homeworkCopy.loginToCreate}>
          <LogInIcon aria-hidden="true" class="min-[450px]:hidden" />
          <span class="max-[449px]:sr-only">{homeworkCopy.loginToCreate}</span>
        </SignInButton>
      {/if}
    {/snippet}
    <!-- Keep absolutely positioned screen reader labels inside the scrolling column. -->
    <section id="introduction" data-detail-tab="introduction" class="relative grid min-w-0 scroll-mt-4 grid-cols-1 items-start gap-4 {overview ? '@min-[60rem]/detail:grid-cols-[minmax(0,1fr)_minmax(18rem,32%)] @min-[60rem]/detail:gap-6' : ''}">
      {#if panel !== "info" && panel !== "comments"}
      <section id="arrangements" aria-label={sectionCopy.agendaTitle} class="grid min-w-0 scroll-mt-4 grid-cols-1 gap-6 [&>*+*]:border-t [&>*+*]:pt-5">
        {#snippet exams()}
        <section id="exams" aria-labelledby="section-exams-heading" class="grid min-w-0 scroll-mt-1 gap-3">
          <h2 id="section-exams-heading" class="section-heading">{sectionCopy.upcomingExams}</h2>
          <SectionExamSection events={sectionExamEvents} {fmtDate} heading={sectionCopy.upcomingExams} {roomMapCopy} locale={data.locale} {sectionCopy} />
        </section>
        {/snippet}
        {#if panel === "exams" || (overview && sectionExamEvents.length)}
          {@render exams()}
        {/if}
        {#if overview}
        <section id="timeline" aria-labelledby="section-timeline-heading" class="@container/calendar grid min-w-0 scroll-mt-4 grid-cols-1 gap-3">
          <h2 id="section-timeline-heading" class="section-heading">{sectionCopy.timelineHeading}</h2>
          <SectionAgenda {personalReady} events={sectionCalendarEvents} {homeworks} semesterEnd={displaySection.semester?.endDate} locale={data.locale} {sectionCopy} {homeworkCopy} {roomMapCopy} {showPersonalStatus} selectHomework={setSelectedHomework} />
        </section>
        {/if}
        {#if overview && !sectionExamEvents.length}
          {@render exams()}
        {/if}
        {#if overview || panel === "homework"}
        <section id="homework" aria-labelledby="section-homework-heading" class="grid min-w-0 scroll-mt-1 gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="section-homework-heading" class="section-heading">{sectionCopy.homeworkHeading}</h2>
            <div class="ms-auto flex flex-wrap items-center justify-end gap-2">{@render homeworkActions()}</div>
          </div>
          {#if personalLoading}
            <p role="status" class="record-meta flex items-center gap-2">
              <Spinner class="size-4" />{sectionCopy.loadingHomework}
            </p>
          {:else if personalReady}
            <SectionHomeworkListView {fmtDateTime} {homeworkCopy} {homeworks} locale={data.locale} {showPersonalStatus} {sectionCopy} selectHomework={setSelectedHomework} />
          {/if}
        </section>
        {/if}
        {#if overview || panel === "schedule"}
        <section id="schedule" aria-labelledby="section-schedule-heading" class="grid min-w-0 scroll-mt-1 gap-3">
          <div id="calendar" class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="section-schedule-heading" class="section-heading">{sectionCopy.classSchedule}</h2>
            {#if sectionCalendarEvents.length || homeworks.some((homework) => homework.submissionDueAt)}
              <Button icon={CalendarPlusIcon} variant="outline" size="sm" class="max-w-full text-center whitespace-normal wrap-anywhere" disabled={!origin} onclick={openCalendarDialog}>{sectionCopy.addToCalendar}</Button>
            {/if}
          </div>
          {#if calendarModule.failed}
            <LazyModuleStatus failed heading={sectionCopy.classSchedule} loadFailed={sectionCopy.operationFailed} retry={data.copy.comments.retry} onRetry={calendarModule.retry} />
          {/if}
          <SectionCalendarTab teachers={displaySection.teachers} {roomMapCopy} locale={data.locale} {sectionCalendarEvents} {sectionCopy} />
        </section>
        {/if}
      </section>
      {/if}
      {#if overview || panel === "info" || panel === "comments"}
      <aside aria-label={panel === "comments" ? sectionCopy.tabs.comments : sectionCopy.basicInfo} class="grid min-w-0 grid-cols-1 gap-6 {overview ? 'border-t pt-6 @min-[60rem]/detail:border-s @min-[60rem]/detail:border-t-0 @min-[60rem]/detail:ps-6 @min-[60rem]/detail:pt-0' : ''} [&>*+*]:border-t [&>*+*]:pt-5">
        {#if panel !== "comments"}
        {#if data.officialProfile}
          <OfficialAcademicProfile
            profile={data.officialProfile}
            locale={data.locale}
            kind="section"
            sectionHeading={sectionCopy.officialIntroduction}
            hiddenFacts={facts.repeatedOfficialFacts}
          />
        {/if}
        <section
          id="section-info"
          aria-labelledby="section-info-heading"
          class="@container/section-context grid min-w-0 gap-4 text-sm not-has-[details,dl,ul]:hidden [&_summary]:min-h-9 [&_summary]:cursor-pointer [&_summary]:py-2 [&_summary]:font-semibold [&_summary]:leading-5 [&_summary:hover]:text-primary-text pointer-coarse:[&_summary]:min-h-11"
          data-section-id={data.section.id}
          bind:this={sectionInfo}
        >
          <h2 id="section-info-heading" class="section-heading">{sectionCopy.basicInfo}</h2>
          {#if displaySection.teachers.length > 3}
            <SectionTeachersCard {primaryName} {sectionCopy} {teacherName} teachers={displaySection.teachers} />
          {/if}
          <SectionBasicInfoAdminClasses {primaryName} section={displaySection} {sectionCopy} />
          <SectionBasicInfoDetails locale={data.locale} {commonCopy} {facts} {primaryName} section={displaySection} {sectionCopy} {periodDetailRows} {yesNo} />
          {#if displaySection.otherCourseSections.length}
            <SectionBasicInfoRelatedSections locale={data.locale} {primaryName} section={displaySection} {sectionCopy} />
          {/if}
        </section>
        <section class="min-w-0">
          {#key `description:section:${data.section.id}`}
            <LazyDescriptionCard
              targetType="section"
              targetId={data.section.id}
              initialData={descriptionData}
              locale={data.locale}
              copy={{ ...data.copy.descriptions, ...data.copy.editor, emptyTitle: sectionCopy.communityIntroductionEmpty, loginToEdit: sectionCopy.loginToContribute }}
              heading={sectionCopy.communityIntroduction}
            />
          {/key}
        </section>
        {/if}
        {#if panel !== "info"}
        <section id="comments" class="grid min-w-0 scroll-mt-4 gap-3" {@attach observeComments(data.section.id)}>
          {#key `comments:section:${data.section.id}`}
            {#if CommentsPanel}
              <CommentsPanel
                targetType="section"
                targetId={data.section.id}
                targets={commentTargets}
                showAllTargets
                heading={sectionCopy.tabs.comments}
              />
            {:else}
              <h2 class="section-heading">{sectionCopy.tabs.comments}</h2>
              {#if visibleCommentsSection === data.section.id}
                <LazyModuleStatus failed={commentsModule.failed} heading={sectionCopy.tabs.comments} loadFailed={data.copy.comments.loadFailed} retry={data.copy.comments.retry} onRetry={commentsModule.retry} />
              {/if}
            {/if}
          {/key}
        </section>
        {/if}
      </aside>
      {/if}
    </section>
  {/snippet}
</SectionDetailPageController>
{/key}

{#if CalendarSubscriptionDialog}
  {#key data.section.id}
    <CalendarSubscriptionDialog
      copy={sectionCopy}
      isOpen={calendarOpen}
      onOpenChange={(open) => { calendarOpen = open; }}
      personalScope={{ label: sectionCopy.subscriptionUrlLabel, description: sectionCopy.subscriptionUrlDescription, linkLabel: sectionCopy.subscriptionMissing }}
      showSubscriptionsLink={false}
      urls={[{
        description: sectionCopy.calendarUrlDescription,
        id: "calendar-url",
        label: sectionCopy.calendarUrlLabel,
        value: calendarUrls.singleCalendarUrl,
      }]}
    />
  {/key}
{/if}
