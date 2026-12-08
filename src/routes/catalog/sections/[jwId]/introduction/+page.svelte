<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import LazyModuleStatus from "#lib/components/LazyModuleStatus.svelte";
import OfficialAcademicProfile from "@/features/catalog/components/OfficialAcademicProfile.svelte";
import SectionBasicInfoAdminClasses from "@/features/section-detail/components/SectionBasicInfoAdminClasses.svelte";
import SectionBasicInfoDetails from "@/features/section-detail/components/SectionBasicInfoDetails.svelte";
import SectionBasicInfoRelatedSections from "@/features/section-detail/components/SectionBasicInfoRelatedSections.svelte";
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
  {#snippet content({ data, descriptionData, commonCopy, notAvailable, primaryName, displaySection, sectionCopy, yesNo, teacherName, periodDetailRows, commentTargets })}
    {@const facts = sectionIntroductionFacts(displaySection, data.officialProfile, primaryName, notAvailable)}
    {@const summary = [
      [sectionCopy.campus, facts.campus],
      [sectionCopy.credits, facts.credits],
      [sectionCopy.assessmentMode, facts.assessment],
      [sectionCopy.gradingScheme, facts.grading],
      [sectionCopy.summaryCapacityMeta, facts.enrollment],
    ].filter(([, value]) => value != null && value !== "")}
    {@const hasFiveFacts = summary.length === 5}
    <section id="introduction" data-detail-tab="introduction" class="grid gap-5 scroll-mt-4">
      {#if summary.length}
        <dl
          class={[
            'grid gap-px overflow-hidden rounded-xl border bg-border @2xl/detail:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]',
            hasFiveFacts ? 'grid-cols-6' : 'grid-cols-2',
          ]}
          aria-label={sectionCopy.basicInfo}
        >
          {#each summary as [label, value], index (label)}
            <div class={[
              'min-w-0 bg-card px-3 py-2.5 sm:px-4 @2xl/detail:col-span-1',
              hasFiveFacts && (index < 2 ? 'col-span-3' : 'col-span-2'),
              !hasFiveFacts && summary.length % 2 === 1 && index === summary.length - 1 && 'col-span-2',
            ]}>
              <dt class="text-xs text-muted-foreground">{label}</dt>
              <dd class="mt-0.5 font-semibold tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            </div>
          {/each}
        </dl>
      {/if}
      <div class="page-frame-reading grid min-w-0 gap-5">
        <div class="grid min-w-0 gap-2">
          <header class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            {#if data.officialProfile}
              <h2 class="section-heading">
                {sectionCopy.officialIntroduction}<span class="ms-2 text-xs font-normal text-muted-foreground">{sectionCopy.officialSource}</span>
              </h2>
            {/if}
            <a href={`/catalog/courses/${displaySection.course.jwId}`} class="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary-text underline underline-offset-4 sm:min-h-8">
              {sectionCopy.courseProfileLink}<ArrowUpRight aria-hidden="true" class="size-3.5 shrink-0" />
            </a>
          </header>
          {#if data.officialProfile}
            <OfficialAcademicProfile profile={data.officialProfile} locale={data.locale} kind="section" hiddenFacts={facts.repeatedOfficialFacts} />
          {/if}
        </div>
        <div class="grid min-w-0 gap-4 border-t pt-4">
          {#if displaySection.teachers.length > 3 || displaySection.teachers.some((teacher) => teacher.teacherTitle || teacher.department)}
            <SectionTeachersCard {primaryName} {sectionCopy} {teacherName} teachers={displaySection.teachers} />
          {/if}
          <SectionBasicInfoAdminClasses {primaryName} section={displaySection} {sectionCopy} />
          <details id="overview" class="border-y">
            <summary class="min-h-11 cursor-pointer py-2.5 text-sm font-medium">{sectionCopy.moreSectionFacts}</summary>
            <div class="pb-2">
              <SectionBasicInfoDetails {commonCopy} {primaryName} section={displaySection} {sectionCopy} {periodDetailRows} {yesNo} />
            </div>
          </details>
          <SectionBasicInfoRelatedSections section={displaySection} {sectionCopy} />
        </div>
        <div class="grid min-w-0 gap-5 border-t pt-4">
          <section class="min-w-0">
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
          <section id="comments" class="scroll-mt-4 min-w-0" {@attach observeComments(data.section.id)}>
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
        </div>
      </div>
    </section>
  {/snippet}
</SectionDetailRoute>
