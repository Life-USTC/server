<script lang="ts">
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import OfficialAcademicProfile from "@/features/catalog/components/OfficialAcademicProfile.svelte";
import SectionBasicInfoAdminClasses from "@/features/section-detail/components/SectionBasicInfoAdminClasses.svelte";
import SectionBasicInfoDetails from "@/features/section-detail/components/SectionBasicInfoDetails.svelte";
import SectionBasicInfoRelatedSections from "@/features/section-detail/components/SectionBasicInfoRelatedSections.svelte";
import SectionIntroductionAgenda from "@/features/section-detail/components/SectionIntroductionAgenda.svelte";
import SectionTeachersCard from "@/features/section-detail/components/SectionTeachersCard.svelte";
import { detailPageModule } from "@/features/section-detail/lib/detail-page-module.svelte";
import { sectionIntroductionFacts } from "@/features/section-detail/lib/section-introduction-facts";
import { legacyDetailDestination } from "@/lib/components/shell/detail-navigation";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { page } from "$app/state";
import SectionDetailRoute from "../SectionDetailRoute.svelte";
import type { ActionData, PageData } from "./$types";

let { data, form }: { data: PageData; form: ActionData } = $props();
const module = detailPageModule(
  () => import("@/features/descriptions/components/DescriptionCard.svelte"),
);
const DescriptionCard = $derived(module.component);
const shellViewer = getShellViewer();
const commentsModule = detailPageModule(
  () => import("@/features/comments/components/CommentsPanel.svelte"),
);
let visibleCommentsSection = $state<number | null>(null);
const CommentsPanel = $derived(
  visibleCommentsSection === data.section.id ? commentsModule.component : null,
);

function observeComments(sectionId: number) {
  return (node: HTMLElement) => {
    const hasCommentTarget = () =>
      location.hash === "#comments" || location.hash.startsWith("#comment-");
    // The shell navigates legacy fragments to their canonical tab. That page
    // owns the read, including comment links that resolve to the homework tab.
    if (
      hasCommentTarget() &&
      legacyDetailDestination("section", new URL(location.href))
    )
      return;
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

<SectionDetailRoute {data} {form}>
  {#snippet content({ data, descriptionData, commonCopy, notAvailable, primaryName, displaySection, sectionCopy, yesNo, teacherName, periodDetailRows, commentTargets, sectionCalendarEvents, homeworks, streamLoading, streamError, retryStreamPanels, viewer })}
    {@const facts = sectionIntroductionFacts(displaySection, data.officialProfile, primaryName, notAvailable)}
    {@const summary = [
      [sectionCopy.campus, facts.campus],
      [sectionCopy.credits, facts.credits],
      [sectionCopy.assessmentMode, facts.assessment],
      [sectionCopy.gradingScheme, facts.grading],
      [sectionCopy.summaryCapacityMeta, facts.enrollment],
    ].filter(([, value]) => value != null && value !== "")}
    <section id="introduction" data-detail-tab="introduction" class="grid scroll-mt-4 gap-6">
      <div class="grid min-w-0 items-start gap-6 @min-[60rem]/detail:grid-cols-[minmax(0,1fr)_minmax(18rem,32%)]">
        <div class="grid min-w-0 gap-6">
          {#if summary.length}
            <dl class="grid grid-cols-[fit-content(36%)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-sm leading-5 [&>dt]:text-muted-foreground [&>dd]:[overflow-wrap:anywhere] [&>dd]:tabular-nums" aria-label={sectionCopy.basicInfo}>
              {#each summary as [label, value] (label)}
                <dt>{label}</dt><dd>{value}</dd>
              {/each}
            </dl>
          {/if}
          <SectionIntroductionAgenda
            events={sectionCalendarEvents}
            {homeworks}
            {sectionCopy}
            locale={data.locale}
            jwId={displaySection.jwId}
            today={data.todayCalendarKey}
            scheduleLoading={streamLoading}
            scheduleFailed={streamError != null}
            homeworkLoading={Boolean(viewer.loading)}
            homeworkFailed={Boolean(viewer.failed)}
            retry={retryStreamPanels}
          />
        </div>
        <aside class="grid min-w-0 border-t pt-5 @min-[60rem]/detail:border-s @min-[60rem]/detail:border-t-0 @min-[60rem]/detail:ps-6 @min-[60rem]/detail:pt-0 [&>*+*:not(#overview)]:border-t" aria-label={sectionCopy.basicInfo}>
          {#if data.officialProfile}
            <section class="grid min-w-0 gap-3 pb-3">
              <h2 class="section-heading">{sectionCopy.officialIntroduction}</h2>
              <OfficialAcademicProfile profile={data.officialProfile} locale={data.locale} kind="section" hiddenFacts={facts.repeatedOfficialFacts} />
            </section>
          {/if}
          {#if displaySection.teachers.length || displaySection.adminClasses.length}
            <div class="@container/section-context grid min-w-0 gap-3 py-3 first:pt-0">
              {#if displaySection.teachers.length}
                <SectionTeachersCard {primaryName} {sectionCopy} {teacherName} teachers={displaySection.teachers} />
              {/if}
              <SectionBasicInfoAdminClasses {primaryName} section={displaySection} {sectionCopy} />
            </div>
          {/if}
          <details id="overview" class="@container/section-context scroll-mt-4">
            <summary class="min-h-11 cursor-pointer py-3 text-sm leading-5 font-medium hover:text-primary-text md:min-h-0 md:py-2">{sectionCopy.moreSectionFacts}</summary>
            <div class="pb-3">
              <SectionBasicInfoDetails {commonCopy} {primaryName} section={displaySection} {sectionCopy} {periodDetailRows} {yesNo} />
            </div>
          </details>
          {#if displaySection.otherCourseSections.length}
            <div class="@container/related min-w-0 py-3">
              <SectionBasicInfoRelatedSections {primaryName} section={displaySection} {sectionCopy} />
            </div>
          {/if}
          <section class="min-w-0 py-3">
            {#key `description:section:${data.section.id}`}
              {#if DescriptionCard}
                <DescriptionCard
                  resolveViewer
                  targetType="section"
                  targetId={data.section.id}
                  initialData={descriptionData}
                  locale={data.locale}
                  copy={{ ...data.copy.descriptions, emptyTitle: sectionCopy.communityIntroductionEmpty, loginToEdit: sectionCopy.loginToContribute }}
                  heading={sectionCopy.communityIntroduction}
                />
              {:else}
                <h2 class="section-heading">{sectionCopy.communityIntroduction}</h2>
                {#if descriptionData.description.renderedHtml}
                  <div class="markdown-preview" data-slot="markdown-preview">
                    {@html descriptionData.description.renderedHtml}
                  </div>
                {/if}
                {#if module.failed || !descriptionData.description.renderedHtml}
                  <LazyModuleStatus failed={module.failed} heading={sectionCopy.communityIntroduction} loadFailed={data.copy.descriptions.loadFailed} retry={data.copy.descriptions.retry} onRetry={module.retry} />
                {/if}
              {/if}
            {/key}
          </section>
          <section id="comments" class="scroll-mt-4 min-w-0 pt-3" {@attach observeComments(data.section.id)}>
            {#key `comments:section:${data.section.id}`}
              {#if CommentsPanel && ($shellViewer.status !== "loading" || page.url.hash === "#comments")}
                <CommentsPanel
                  initialData={data.commentsData}
                  targetType="section"
                  targetId={data.section.id}
                  targets={commentTargets}
                  showAllTargets
                  heading={sectionCopy.tabs.comments}
                />
              {:else}
                <h2 class="mb-3 section-heading">{sectionCopy.tabs.comments}</h2>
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
</SectionDetailRoute>
