<script lang="ts">
import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import CalendarPlusIcon from "@lucide/svelte/icons/calendar-plus";
import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
import LogInIcon from "@lucide/svelte/icons/log-in";
import PlusIcon from "@lucide/svelte/icons/plus";
import TableIcon from "@lucide/svelte/icons/table-2";
import { tick } from "svelte";
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import SignInButton from "#lib/components/SignInButton.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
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
import { sectionTableAnchor } from "@/features/section-detail/lib/section-detail-tab";
import { sectionIntroductionFacts } from "@/features/section-detail/lib/section-introduction-facts";
import { rememberOverviewPosition } from "@/features/section-detail/lib/section-overview-position";
import { legacyDetailDestination } from "@/lib/components/shell/detail-navigation";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { page } from "$app/state";
import type { ActionData, PageData } from "./$types";

let { data, form }: { data: PageData; form: ActionData } = $props();
const sectionCopy = $derived(data.copy.sectionDetail);
const commonCopy = $derived(data.copy.common);
const homeworkCopy = $derived(data.copy.homeworks);
const roomMapCopy = $derived(data.copy.roomMap);
const notAvailable = $derived(sectionCopy.notAvailable);
const showTables = $derived(
  page.url.searchParams.get("view") === "table" ||
    data.homeworkView === "list" ||
    Boolean(data.focusedHomeworkId) ||
    Boolean(sectionTableAnchor(page.url.hash)),
);

function arrangementHref(tables: boolean) {
  const url = new URL(page.url.href);
  url.searchParams.delete("view");
  url.searchParams.delete("homeworkView");
  url.searchParams.delete("homeworkId");
  if (tables) url.searchParams.set("view", "table");
  return `${url.pathname}${url.search}#${tables ? "arrangements" : "timeline"}`;
}

const compactActionClass = "max-[449px]:size-11 max-[449px]:p-0";

const shellViewer = getShellViewer();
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
let overview = $state<HTMLDetailsElement>();

// Replacing the viewer-specific controller must not undo a native disclosure
// click or keyboard activation, even if it happened before hydration.
$effect.pre(() => {
  const key = controllerKey;
  const previous = overview;
  if (!previous?.open || previous.dataset.sectionId !== String(data.section.id))
    return;
  const restorePosition = rememberOverviewPosition(previous);
  const focused = previous.matches(":focus-within");
  void tick().then(() => {
    const current = overview;
    if (controllerKey !== key || !current || current === previous) return;
    current.open = true;
    restorePosition?.(current);
    if (focused && document.activeElement === document.body) {
      current.querySelector("summary")?.focus({ preventScroll: true });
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

<CatalogDetailHead title={data.socialMetadata.title} structuredDataJson={data.structuredDataJson} />

{#key controllerKey}
<SectionDetailPageController {data} {form}>
  {#snippet content({ descriptionData, primaryName, displaySection, yesNo, teacherName, periodDetailRows, commentTargets, sectionCalendarEvents, sectionExamEvents, homeworks, personalLoading, personalReady, showPersonalStatus, showHomeworkSignIn, fmtDate, fmtDateTime, openCalendarDialog, canWriteHomework, openHomeworkAuditDialog, openCreateHomeworkDialog, setSelectedHomework })}
    {@const facts = sectionIntroductionFacts(displaySection, data.officialProfile, primaryName, notAvailable)}
    {@const summary = [
      [sectionCopy.campus, facts.campus],
      [sectionCopy.credits, facts.credits],
      [sectionCopy.assessmentMode, facts.assessment],
      [sectionCopy.gradingScheme, facts.grading],
      [sectionCopy.summaryCapacityMeta, facts.enrollment],
    ].filter(([, value]) => value != null && value !== "")}
    <section id="introduction" data-detail-tab="introduction" class="relative grid scroll-mt-4 gap-6">
      <div class="grid min-w-0 items-start gap-6 @min-[60rem]/detail:grid-cols-[minmax(0,1fr)_minmax(18rem,32%)]">
        <div class="grid min-w-0 gap-6">
          {#if summary.length}
            <dl class="grid grid-cols-[fit-content(36%)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-sm leading-5 [&>dt]:text-muted-foreground [&>dd]:[overflow-wrap:anywhere] [&>dd]:tabular-nums" aria-label={sectionCopy.basicInfo}>
              {#each summary as [label, value] (label)}
                <dt>{label}</dt><dd>{value}</dd>
              {/each}
            </dl>
          {/if}
          <section id="arrangements" aria-labelledby="arrangements-title" class="grid min-w-0 scroll-mt-4 gap-4">
            <div id="timeline" class="flex scroll-mt-4 flex-wrap items-center justify-between gap-2">
              <h2 id="arrangements-title" class="section-heading">{sectionCopy.agendaTitle}</h2>
              <div class="ms-auto flex flex-wrap items-center justify-end gap-2">
                <div role="group" aria-label={data.copy.common.collectionView.label} class="inline-flex shrink-0 rounded-full border bg-card p-0.5">
                  <Button href={arrangementHref(false)} size="icon-sm" class="pointer-coarse:size-11" variant={showTables ? "ghost" : "secondary"} icon={CalendarClockIcon} aria-label={sectionCopy.routeTabs.timeline} title={sectionCopy.routeTabs.timeline} aria-current={showTables ? undefined : "location"} />
                  <Button href={arrangementHref(true)} size="icon-sm" class="pointer-coarse:size-11" variant={showTables ? "secondary" : "ghost"} icon={TableIcon} aria-label={sectionCopy.agendaTable} title={sectionCopy.agendaTable} aria-current={showTables ? "location" : undefined} />
                </div>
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
              </div>
            </div>
            {#if personalLoading}
              <p role="status" class="record-meta flex items-center gap-2">
                <Spinner class="size-4" />{sectionCopy.loadingHomework}
              </p>
            {/if}
            {#if showTables}
              <section id="exams" aria-labelledby="section-exams-heading" class="grid min-w-0 scroll-mt-4 gap-3">
                <h3 id="section-exams-heading" class="section-heading">{sectionCopy.upcomingExams}</h3>
                <SectionExamSection events={sectionExamEvents} {fmtDate} heading={sectionCopy.upcomingExams} {roomMapCopy} locale={data.locale} {sectionCopy} />
              </section>
              <section id="homework" aria-labelledby="section-homework-heading" class="grid min-w-0 scroll-mt-4 gap-3">
                <h3 id="section-homework-heading" class="section-heading">{sectionCopy.homeworkHeading}</h3>
                {#if personalReady}
                  <SectionHomeworkListView {fmtDateTime} {homeworkCopy} {homeworks} locale={data.locale} {showPersonalStatus} {sectionCopy} selectHomework={setSelectedHomework} />
                {/if}
              </section>
              <section id="schedule" aria-labelledby="section-schedule-heading" class="grid min-w-0 scroll-mt-4 gap-3">
                <div id="calendar" class="flex flex-wrap items-center justify-between gap-2">
                  <h3 id="section-schedule-heading" class="section-heading">{sectionCopy.classSchedule}</h3>
                  {#if sectionCalendarEvents.length}
                    <Button icon={CalendarPlusIcon} variant="outline" size="sm" onclick={openCalendarDialog}>{sectionCopy.addToCalendar}</Button>
                  {/if}
                </div>
                <SectionCalendarTab {roomMapCopy} locale={data.locale} {sectionCalendarEvents} {sectionCopy} />
              </section>
            {:else}
              <SectionAgenda {personalReady} events={sectionCalendarEvents} {homeworks} semesterEnd={displaySection.semester?.endDate} locale={data.locale} {sectionCopy} {homeworkCopy} {roomMapCopy} {showPersonalStatus} selectHomework={setSelectedHomework} />
            {/if}
          </section>
        </div>
        <aside class="grid min-w-0 gap-4 border-t pt-4 @min-[60rem]/detail:border-s @min-[60rem]/detail:border-t-0 @min-[60rem]/detail:ps-6 @min-[60rem]/detail:pt-0 [&>*+*]:border-t [&>*+*]:pt-4" aria-label={sectionCopy.basicInfo}>
          {#if data.officialProfile}
            <OfficialAcademicProfile
              profile={data.officialProfile}
              locale={data.locale}
              kind="section"
              sectionHeading={sectionCopy.officialIntroduction}
              hiddenFacts={facts.repeatedOfficialFacts}
            />
          {/if}
          <section class="@container/section-context grid min-w-0 gap-3">
            <h2 class="section-heading">{sectionCopy.basicInfo}</h2>
            {#if displaySection.teachers.length}
              <SectionTeachersCard {primaryName} {sectionCopy} {teacherName} teachers={displaySection.teachers} />
            {/if}
            <SectionBasicInfoAdminClasses {primaryName} section={displaySection} {sectionCopy} />
            {#if displaySection.otherCourseSections.length}
              <SectionBasicInfoRelatedSections {primaryName} section={displaySection} {sectionCopy} />
            {/if}
            <details id="overview" class="scroll-mt-4" data-section-id={data.section.id} bind:this={overview}>
              <summary class="min-h-11 cursor-pointer py-2 text-sm font-semibold leading-5 hover:text-primary-text md:min-h-0">{sectionCopy.moreSectionFacts}</summary>
              <SectionBasicInfoDetails {commonCopy} {primaryName} section={displaySection} {sectionCopy} {periodDetailRows} {yesNo} />
            </details>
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
        </aside>
      </div>
    </section>
  {/snippet}
</SectionDetailPageController>
{/key}
