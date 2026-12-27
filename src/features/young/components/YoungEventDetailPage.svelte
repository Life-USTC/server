<script lang="ts">
import { ChevronRightIcon } from "@lucide/svelte";
import { onMount } from "svelte";
import DetailPoster from "#lib/components/DetailPoster.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import ModelIcon from "#lib/components/ModelIcon.svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import Panel from "#lib/components/Panel.svelte";
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import type { EventPublication } from "@/features/agent/server/items";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import type { eventDestinations } from "@/features/campus-map/server/locations";
import { UNION_TICKETING_LINK } from "@/features/catalog-links/lib/catalog-link-catalog-official-services";
import {
  catalogLinkVisitHref,
  localizeCatalogLink,
} from "@/features/catalog-links/lib/catalog-links";
import { commentTargetPermalinkBaseHref } from "@/features/comments/lib/comment-panel-links";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import AddSourceTodo from "@/features/todos/AddSourceTodo.svelte";
import type {
  YoungSourceFreshness,
  YoungWebEventDetail,
} from "@/features/young/server/young-event-service";
import type { AppLocale } from "@/i18n/config";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import {
  youngCategories,
  youngCategoryLabel,
  youngSeriesWithoutSignupWindow,
  youngSessionCount,
} from "../lib/young-event-category";
import { createYoungEventClock } from "../lib/young-event-clock.svelte";
import {
  youngDateRange,
  youngEventCapacity,
  youngLegacyOrganizerLabel,
  youngMentionsUnionTicketing,
  youngTimestamp,
} from "../lib/young-event-display";
import { youngEventStatus } from "../lib/young-event-status";
import { youngDetailHref } from "../lib/young-navigation";
import {
  youngOrganizationFilter,
  youngOrganizerHref,
} from "../lib/young-organization-filter";
import YoungEventStatus from "./YoungEventStatus.svelte";
import YoungEventTimeline from "./YoungEventTimeline.svelte";
import YoungReminderSettings from "./YoungReminderSettings.svelte";
import YoungSourceNotice from "./YoungSourceNotice.svelte";

type Props = {
  copy: {
    comments: Pick<AppPageCopy["comments"], "title" | "retry" | "loadFailed">;
    youngEvents: AppPageCopy["youngEvents"];
  };
  event: YoungWebEventDetail;
  publications: EventPublication[];
  locations: ReturnType<typeof eventDestinations>["entries"];
  locale: AppLocale;
  source: YoungSourceFreshness;
};

let { copy, event, locale, source, locations, publications }: Props = $props();
const relatedNoticesId = $props.id();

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
const capacityLabel = $derived(
  youngEventCapacity(event, youngCopy.unknownValue),
);
const organizers = $derived(event.organizers ?? []);
const sponsors = $derived(event.sponsors ?? []);
const units = $derived.by(() => {
  const byId = new Map<
    string,
    { sourceId: string; name: string | null; roles: string[] }
  >();
  function add(unit: { sourceId: string; name: string | null }, role: string) {
    const row = byId.get(unit.sourceId) ?? { ...unit, roles: [] as string[] };
    row.name ??= unit.name;
    if (!row.roles.includes(role)) row.roles.push(role);
    byId.set(unit.sourceId, row);
  }
  if (event.departmentId)
    add(
      { sourceId: event.departmentId, name: event.department },
      youngCopy.organizingUnits,
    );
  for (const unit of sponsors) add(unit, youngCopy.sponsor);
  for (const unit of organizers) add(unit, youngCopy.deliveryUnits);
  return [...byId.values()];
});
const legacyOrganizer = $derived(youngLegacyOrganizerLabel(event));
const signupHref = "https://young.ustc.edu.cn";
const showTicketing = $derived(
  youngMentionsUnionTicketing(event.description) ||
    youngMentionsUnionTicketing(event.participationNotes),
);
</script>

{#snippet organizationLinks(units: NonNullable<YoungWebEventDetail["organizers"]>)}
  <ul class="flex flex-wrap gap-x-3 gap-y-1">
    {#each units as unit (unit.sourceId)}
      <li class="min-w-0">
        <a class="text-primary-text underline decoration-current/40 underline-offset-4 hover:decoration-current" href={youngOrganizerHref(youngOrganizationFilter(unit.sourceId))}><ModelIcon model="organizer" />{unit.name ?? `${youngCopy.organizationNamePending} (${unit.sourceId})`}</a>
      </li>
    {/each}
  </ul>
{/snippet}

<header>
  {#if event.imageUrl}
    {#key event.imageUrl}
      <DetailPoster src={event.imageUrl} name={event.name} label={youngCopy.poster} failedLabel={youngCopy.posterFailed} retryLabel={copy.comments.retry} />
    {/key}
  {/if}
<div class={["page-frame page-frame-content detail-frame-gutter relative pb-6", !event.imageUrl && "page-top-inset"]}>
  <div class="grid min-w-0 gap-4 border-b pb-6">
    <PageHeader inlineActions eyebrow={youngCategoryLabel(event.category, youngCopy) ?? youngCopy.eventName} title={event.name}>
      {#snippet belowTitle()}
        {#if event.seriesParent}
          <p class="mt-1 text-sm text-muted-foreground wrap-anywhere">
            {youngCopy.seriesParent} ·
            <a class="text-primary-text underline decoration-current/40 underline-offset-4 hover:decoration-current" href={youngDetailHref(event.seriesParent.youngId)}>{event.seriesParent.name}</a>
          </p>
        {/if}
      {/snippet}
      {#snippet actions()}<SaveButton type="event" id={event.youngId} name={event.name} />{/snippet}
    </PageHeader>
    <div class="grid min-w-0 gap-4">
      <div class="flex min-w-0 flex-wrap items-center gap-2">
        <YoungEventStatus {status} />
        {#each badges as badge (badge)}
          <Badge variant="outline">{badge}</Badge>
        {/each}
      </div>
      <dl class="grid empty:hidden grid-cols-[fit-content(36%)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-sm leading-5 [&>dt]:text-muted-foreground [&>dd]:[overflow-wrap:anywhere] [&>dd]:tabular-nums" >
        {#if event.startAt}
          <dt>{youngCopy.eventTime}</dt><dd>{youngDateRange(event.startAt,event.endAt,youngCopy, locale)}</dd>
        {/if}
        {#if !perSession && event.requiresSignup !== false && event.applyStartAt}
          <dt>{youngCopy.signupWindow}</dt><dd>{youngDateRange(event.applyStartAt,event.applyEndAt,youngCopy,locale)}</dd>
        {:else if !perSession && event.requiresSignup !== false && event.applyEndAt}
          <dt>{youngCopy.signupDeadline}</dt><dd>{youngTimestamp(event.applyEndAt,locale)}</dd>
        {/if}
        {#if locations.length}
          <dt>{youngCopy.location}</dt>
          <dd class="grid gap-1">
            {#each locations as { label, links } (label)}
              <div>
                {#if links.length === 1}
                  <PlaceLink target={links[0]} {label} />
                {:else}
                  {label}
                  {#if links.length}
                    <div class="flex flex-wrap gap-x-3 gap-y-1">
                      {#each links as target (target.href)}
                        <PlaceLink {target} />
                      {/each}
                    </div>
                  {/if}
                {/if}
              </div>
            {/each}
          </dd>
        {:else if event.description && !perSession && !event.isOnline}
          <dt>{youngCopy.location}</dt><dd><a class="text-primary-text underline" href="#event-description">{youngCopy.sectionDescription} ↓</a></dd>
        {/if}
        {#if !perSession && event.requiresSignup === false}
          <dt>{youngCopy.signupRequirement}</dt><dd>{youngCopy.signupNotRequired}</dd>
        {:else if !perSession && event.requiresSignup && !event.applyStartAt && !event.applyEndAt}
          <dt>{youngCopy.signupWindow}</dt><dd>{youngCopy.timeline.undated}</dd>
        {/if}
        {#if capacityLabel}
          <dt>{youngCopy.capacity}</dt><dd>{capacityLabel}</dd>
        {/if}
        {#if event.hours != null}
          <dt>{youngCopy.hours}</dt><dd>{event.hours}</dd>
        {/if}
      </dl>
      <YoungSourceNotice {source} labels={youngCopy} />
      <div class="flex flex-wrap items-center gap-2 [&>.subscription-facts]:basis-full">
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
      <YoungReminderSettings id={event.youngId} copy={youngCopy.workspace} />
      {#if publications.length}
        <section class="grid min-w-0 gap-2" aria-labelledby={relatedNoticesId}>
          <h2 id={relatedNoticesId} class="section-heading">{youngCopy.relatedPublications}</h2>
          <ul class="min-w-0 divide-y rounded-lg border bg-card">
            {#each publications as publication (publication.id)}
              {@const titleId = `${relatedNoticesId}-${publication.id}`}
              <li>
                <a
                  class="group flex min-h-12 min-w-0 items-center gap-3 rounded-md px-3 py-2 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  href={publicationDetailHref(publication.id,undefined,publication.publicationType)}
                  aria-labelledby={titleId}
                >
                  <span class="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                    <span id={titleId} class="text-sm font-medium text-primary-text underline-offset-4 group-hover:underline">{publication.title}</span>
                    <span class="record-meta flex flex-wrap items-baseline gap-x-2">
                      <span>{publication.source}</span>
                      {#if publication.publishedAt}
                        <span class="inline-flex items-baseline gap-x-2">
                          <span aria-hidden="true">·</span>
                          <time datetime={publication.publishedAt.toISOString()}>{formatShanghaiDate(publication.publishedAt)}</time>
                        </span>
                      {/if}
                    </span>
                  </span>
                  <ChevronRightIcon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </a>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
      <YoungEventTimeline {event} now={now()} copy={youngCopy} />
      <dl class="grid empty:hidden grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm wrap-anywhere [&>dt]:text-muted-foreground">
        {#if event.department && !event.departmentId}
          <dt>{youngCopy.organizingUnits}</dt><dd>{event.department}</dd>
        {/if}
        {#each units as unit (unit.sourceId)}
          <dt>{unit.roles.join(" · ")}</dt><dd>{@render organizationLinks([unit])}</dd>
        {/each}
        {#if !organizers.length && legacyOrganizer && legacyOrganizer !== event.department}
          <dt>{youngCopy.deliveryUnits}</dt>
          <dd>
            {#if event.organizerId}
              <a class="text-primary-text underline decoration-current/40 underline-offset-4 hover:decoration-current" href={`/catalog/young-organizers/${encodeURIComponent(event.organizerId)}`}><ModelIcon model="organizer" />{legacyOrganizer}</a>
            {:else}{legacyOrganizer}{/if}
          </dd>
        {/if}
      </dl>

    </div>
  </div>
</div>
</header>

<div class="page-frame page-frame-content detail-frame-gutter pb-6">
  <div class="grid min-w-0 gap-8">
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
