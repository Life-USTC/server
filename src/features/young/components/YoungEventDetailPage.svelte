<script lang="ts">
import { ChevronRightIcon } from "@lucide/svelte";
import { onMount } from "svelte";
import DetailPoster from "#lib/components/DetailPoster.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import Panel from "#lib/components/Panel.svelte";
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import ActivityDetailSection from "@/features/activities/components/ActivityDetailSection.svelte";
import type { ActivityDetailData } from "@/features/activities/lib/activity";
import { UNION_TICKETING_LINK } from "@/features/catalog-links/lib/catalog-link-catalog-official-services";
import {
  catalogLinkVisitHref,
  localizeCatalogLink,
} from "@/features/catalog-links/lib/catalog-links";
import { commentTargetPermalinkBaseHref } from "@/features/comments/lib/comment-panel-links";
import AddSourceTodo from "@/features/todos/AddSourceTodo.svelte";
import type {
  YoungSourceFreshness,
  YoungWebEventDetail,
} from "@/features/young/server/young-event-service";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import {
  youngCategories,
  youngCategoryLabel,
  youngSeriesWithoutSignupWindow,
  youngSessionCount,
} from "../lib/young-event-category";
import { createYoungEventClock } from "../lib/young-event-clock.svelte";
import {
  youngDateRange,
  youngMentionsUnionTicketing,
  youngTimestamp,
} from "../lib/young-event-display";
import { youngEventStatus } from "../lib/young-event-status";
import { youngDetailHref } from "../lib/young-navigation";
import YoungEventStatus from "./YoungEventStatus.svelte";
import YoungEventTimeline from "./YoungEventTimeline.svelte";
import YoungSourceNotice from "./YoungSourceNotice.svelte";

type Props = Omit<ActivityDetailData, "copy" | "event"> & {
  copy: {
    comments: Pick<AppPageCopy["comments"], "title" | "retry" | "loadFailed">;
    youngEvents: AppPageCopy["youngEvents"];
  };
  event: YoungWebEventDetail;
  source: YoungSourceFreshness;
};

let { copy, event, source, ...overview }: Props = $props();
const locale = $derived(overview.locale);
const data = $derived({ ...overview, event, copy });

let CommentsPanel = $state<
  | typeof import("@/features/comments/components/CommentsPanel.svelte").default
  | null
>(null);
let commentsLoadError = $state(false);
let detailModulesLoading = $state(true);

async function loadDetailModules() {
  detailModulesLoading = true;
  commentsLoadError = false;
  try {
    const result = await import(
      "@/features/comments/components/CommentsPanel.svelte"
    );
    CommentsPanel = result.default;
  } catch {
    commentsLoadError = true;
  } finally {
    detailModulesLoading = false;
  }
}

onMount(() => {
  void loadDetailModules();
});

function hideBrokenImage(event: Event) {
  const target = event.target;
  if (target instanceof HTMLImageElement) target.hidden = true;
}

const youngCopy = $derived(copy.youngEvents);
const badges = $derived(
  [
    ...new Set([
      youngCategoryLabel(event.category, youngCopy),
      event.activityLevel,
      event.module,
      event.form,
      event.isOnline === true ? youngCopy.online : null,
    ]),
  ].filter((value): value is string => value != null && value !== ""),
);
const series = $derived(event.category === youngCategories.series);
const sessions = $derived(event.seriesSessions);
const perSession = $derived(youngSeriesWithoutSignupWindow(event));
const chooseSession = $derived(perSession && sessions.length > 0);
const now = createYoungEventClock(() => [event, ...sessions], "timeline");
const status = $derived(youngEventStatus(event, now(), youngCopy));
const signupHref = "https://young.ustc.edu.cn";
const showTicketing = $derived(
  youngMentionsUnionTicketing(event.description) ||
    youngMentionsUnionTicketing(event.participationNotes),
);
</script>

{#if event.imageUrl}
  {#key event.imageUrl}
    <DetailPoster src={event.imageUrl} name={event.name} label={youngCopy.poster} failedLabel={youngCopy.posterFailed} retryLabel={copy.comments.retry} />
  {/key}
{/if}

<ActivityDetailSection {data} {status} showPoster={!!event.imageUrl} class="border-b">
  {#snippet belowTitle()}
    {#if event.seriesParent}
      <p class="mt-1 text-sm text-muted-foreground wrap-anywhere">
        {youngCopy.seriesParent} ·
        <a class="text-primary-text underline decoration-current/40 underline-offset-4 hover:decoration-current" href={youngDetailHref(event.seriesParent.youngId)}>{event.seriesParent.name}</a>
      </p>
    {/if}
    {#if badges.length}
      <div class="mt-3 flex min-w-0 flex-wrap items-center gap-2">
        {#each badges as badge (badge)}
          <Badge variant="outline">{badge}</Badge>
        {/each}
      </div>
    {/if}
  {/snippet}
  {#snippet officialActions()}
    <YoungSourceNotice {source} labels={youngCopy} />
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      {#if chooseSession}
        <Button variant="primary" href="#sessions">{youngCopy.viewSessions} · {youngSessionCount(sessions.length, youngCopy)}</Button>
      {/if}
      <Button
        variant={chooseSession ? "outline" : "primary"}
        href={signupHref}
        rel="noreferrer noopener"
        target="_blank"
      >
        {status.canRegister ? youngCopy.signupCta : youngCopy.viewOfficial}
      </Button>
      {#if !series && !event.sourceMissing}
        {#if status.canRegister && event.applyEndAt && Date.parse(event.applyEndAt)>now()}
          <span id="signup"><AddSourceTodo label={youngCopy.todoSignup} title={youngCopy.todoSignup+" · "+event.name} at={event.applyEndAt} anchor="#signup" /></span>
        {/if}
        {#if event.startAt && Date.parse(event.startAt)>now()}
          <span id="attend"><AddSourceTodo label={youngCopy.todoAttend} title={youngCopy.todoAttend+" · "+event.name} at={event.startAt} anchor="#attend" /></span>
        {/if}
      {/if}
      {#if showTicketing}
        <Button
          href={catalogLinkVisitHref(UNION_TICKETING_LINK.slug)}
          rel="noopener noreferrer"
          target="_blank"
          variant="outline"
        >
          {localizeCatalogLink(UNION_TICKETING_LINK, locale).title}
        </Button>
      {/if}
    </div>
  {/snippet}
</ActivityDetailSection>

<div class="page-frame page-frame-content detail-frame-gutter py-6">
  <div class="grid min-w-0 gap-8">
    <YoungEventTimeline {event} now={now()} copy={youngCopy} />
    {#if series || sessions.length}
      <Panel>
        {#snippet header()}
          <h2 id="sessions" class="section-heading scroll-mt-20 lg:scroll-mt-4" tabindex="-1">
            {youngCopy.seriesSessions}
            {#if sessions.length}
              <span class="ml-1 text-sm font-normal text-muted-foreground">{youngSessionCount(sessions.length, youngCopy)}</span>
            {/if}
          </h2>
        {/snippet}
        {#if sessions.length}
          <ul class="divide-y">
            {#each sessions as session (session.youngId)}
              {@const phase = youngEventStatus(session, now(), youngCopy)}
              <li>
                <MobileListCard href={youngDetailHref(session.youngId)} class="items-center px-0">
                  <Item.Content class="min-w-0">
                    <div class="flex flex-wrap items-start gap-2">
                      <Item.Title class="min-w-32 flex-1 line-clamp-none text-primary-text wrap-anywhere">{session.name}</Item.Title>
                      <YoungEventStatus status={phase} />
                    </div>
                    <p class="record-meta wrap-anywhere">
                      <span class="tabular-nums">{youngDateRange(session.startAt, session.endAt, youngCopy, locale) ?? youngCopy.timeline.undated}</span>
                      {#if session.location} · {session.location}{/if}
                    </p>
                    {#if phase.milestone}
                      <p class="text-xs text-muted-foreground tabular-nums">
                        {phase.milestone.label} · <time datetime={phase.milestone.at}>{youngTimestamp(phase.milestone.at,locale)}</time>
                      </p>
                    {/if}
                  </Item.Content>
                  <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
                </MobileListCard>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-sm text-muted-foreground">{youngCopy.noSessionsListed}</p>
        {/if}
      </Panel>
    {/if}
    {#if event.description}
      <Panel>
        {#snippet header()}
          <h2 id="event-description" tabindex="-1" class="section-heading scroll-mt-20">
            {youngCopy.sectionDescription}
          </h2>
        {/snippet}
        <div class="young-event-copy [--paragraph-indent:0]" onerrorcapture={hideBrokenImage}>
          <RenderedMarkdown html={event.description} />
        </div>
      </Panel>
    {/if}
    {#if event.participationNotes}
      <Panel>
        {#snippet header()}
          <h2 class="section-heading">
            {youngCopy.sectionNotes}
          </h2>
        {/snippet}
        <div class="young-event-copy [--paragraph-indent:0]" onerrorcapture={hideBrokenImage}>
          <RenderedMarkdown html={event.participationNotes} />
        </div>
      </Panel>
    {/if}
    <section id="comments" class="scroll-mt-4">
      {#key `comments:young-event:${event.youngId}`}
        {#if CommentsPanel}
          <CommentsPanel

            heading={copy.comments.title}
            permalinkBaseHref={commentTargetPermalinkBaseHref({
              type: "young-event",
              youngId: event.youngId,
            })}
            targetType="young-event"
            youngId={event.youngId}
          />
        {:else if commentsLoadError}
          <Alert.Root variant="destructive">
            <Alert.Description>{copy.comments.loadFailed}</Alert.Description>
            <Alert.Action>
              <Button
                size="sm"
                variant="outline"
                onclick={() => void loadDetailModules()}
              >
                {copy.comments.retry}
              </Button>
            </Alert.Action>
          </Alert.Root>
        {:else if detailModulesLoading}
          <div
            class="grid gap-3"
            aria-busy="true"
            aria-label={copy.comments.title}
          >
            <Skeleton class="h-5 w-24" />
            <Skeleton class="h-16 w-full" />
          </div>
        {/if}
      {/key}
    </section>
  </div>
</div>

<style>
  .young-event-copy :global(img) {
    background: var(--muted);
    display: block;
    height: auto !important;
    margin: 0.75rem auto;
    max-height: 18rem;
    max-width: min(100%, 24rem);
    object-fit: contain;
    width: auto !important;
  }
</style>
