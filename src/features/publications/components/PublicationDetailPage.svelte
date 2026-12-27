<script lang="ts">
import Download from "@lucide/svelte/icons/download";
import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DetailPoster from "#lib/components/DetailPoster.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { formatShanghaiDate } from "#lib/time/shanghai-format.js";
import PlaceLink from "@/features/campus-map/PlaceLink.svelte";
import { publicationAttributionValue } from "@/features/publications/lib/publication-attribution";
import {
  noticeFollowHref,
  publicationDetailHref,
  publicationListHref,
  publicationReturnHref,
} from "@/features/publications/lib/publication-page-navigation";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import AddSourceTodo from "@/features/todos/AddSourceTodo.svelte";
import { formatBytes } from "@/shared/lib/format-bytes";
import { page } from "$app/state";
import type { PageServerData } from "../../../routes/news/[id]/$types";
import PublicationBody from "./PublicationBody.svelte";
import PublicationBrief from "./PublicationBrief.svelte";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  data,
  copy,
}: {
  data: Pick<PageServerData, "publication">;
  copy: PublicationPageCopy;
} = $props();
const publication = $derived(data.publication);
let body = $state<HTMLElement>();
const revision = $derived(publication.revision);
const brief = $derived(publication.brief);
const topics = $derived([
  ...new Set([...publication.topics, ...(brief?.tags ?? [])]),
]);
const isNotice = $derived(publication.publicationType === "notice");
const summary = $derived.by(() => {
  if (publication.wechatMetadata) return revision.summary.trim();
  const characters = Array.from(revision.summary.trim());
  return characters.length > 120
    ? `${characters.slice(0, 119).join("")}…`
    : characters.join("");
});
const returnHref = $derived(
  publicationReturnHref(
    page.url.searchParams.get("from"),
    publication.publicationType,
  ),
);
const articleInformation = $derived(
  (
    [
      [copy.author, revision.author],
      [
        copy.reporter,
        revision.reporter !== revision.author ? revision.reporter : null,
      ],
      [copy.editor, revision.editor],
      [copy.originalPublisher, revision.originalPublisher],
      [copy.category, revision.category],
    ] as const
  ).flatMap(([label, value]) => {
    const cleaned = publicationAttributionValue(value);
    return cleaned ? ([[label, cleaned]] as const) : [];
  }),
);
</script>

<svelte:head><title>{revision.title} · {copy.pageTitle} - Life@USTC</title></svelte:head>

{#if publication.cover}
  {#key publication.cover}
    <DetailPoster src={publication.cover} name={revision.title} label={copy.openImage} failedLabel={copy.imageFailed} retryLabel={copy.retry} />
  {/key}
{/if}
<div class="detail-frame-gutter pb-4" class:page-top-inset={!publication.cover}>
<CollectionPage
  eyebrow={publication.publicationType === "news" ? copy.news : copy.notice}
  inlineActions
  actionsClass="w-auto"
  headerClass="gap-3"
  title={revision.title}
  titleClass="[overflow-wrap:anywhere]"
  width="reading"
>
  {#snippet actions()}<SaveButton type="publication" id={publication.id} name={revision.title} />{/snippet}
  {#snippet after()}
    <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
      <a class="min-w-0 hover:underline" href={publication.organizerHref ?? publicationListHref({type: publication.publicationType, source: [publication.source.id]})}>{publication.source.name}</a>
      {#each publication.mapLinks as target (target.href)}<PlaceLink {target}/>{/each}
      {#if revision.publishedAt}<time datetime={new Date(revision.publishedAt).toISOString()}>{formatShanghaiDate(revision.publishedAt)}</time>{/if}
      {#if revision.updatedAtSource && (!revision.publishedAt || formatShanghaiDate(revision.updatedAtSource) !== formatShanghaiDate(revision.publishedAt))}
        <span>{copy.updatedAt}: {formatShanghaiDate(revision.updatedAtSource)}</span>
      {/if}
    </div>
    {#if topics.length}
      <div class="mt-2 flex min-w-0 flex-wrap gap-x-3 text-sm text-primary-text [overflow-wrap:anywhere]">
        {#each topics as keyword (keyword)}
          <a class="py-1 hover:underline underline-offset-4" href={publicationListHref(publication.topics.includes(keyword)
            ? {type: publication.publicationType, keyword}
            : {type: publication.publicationType, query: keyword, fold: true})}>#{keyword}</a>
        {/each}
      </div>
    {/if}
    {#if summary && !brief}
      <p class="mt-3 text-pretty text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]" class:line-clamp-2={!publication.wechatMetadata}>{copy.summaryPrefix}{summary}</p>
    {/if}
  {/snippet}

    <div class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      {#if brief}
        <PublicationBrief
          {brief}
          type={publication.publicationType}
          summaryPrefix={copy.summaryPrefix}
          fallbackSummary={summary}
          inlineExcerpts={publication.inlineExcerpts}
          c={copy.campus}
          articleId={publication.id}
          from={returnHref}
        />
      {/if}
        <div class="flex flex-wrap items-center gap-3 empty:hidden">
          <AddSourceTodo label={copy.addTodo} title={revision.title} {body} />
          {#if isNotice}
          <Button variant="link" class="px-0 text-primary-text" href={noticeFollowHref(topics.length === 1 ? topics[0] : undefined)}>
            {copy.follow}
          </Button>
          {/if}
        </div>
      {#if !publication.cover || publication.wechatMetadata || publication.renderedBodyHtml.trim()}
        {#key publication}
          <div bind:this={body}><PublicationBody html={publication.renderedBodyHtml} inlineImageUrls={publication.inlineImageUrls} emptyLabel={publication.wechatMetadata && revision.sourcePageUrl ? copy.wechatMetadata : copy.noBody} {copy} /></div>
        {/key}
      {/if}
    {#if revision.sourcePageUrl}
      <footer class="flex flex-wrap items-center gap-x-5 gap-y-1 border-t pt-3">
        <Button href={revision.sourcePageUrl}
          variant="link" class="px-0 text-primary-text"
          target="_blank" rel="noreferrer noopener">
          {publication.source.organizationLevel === "wechat" ? copy.wechatOriginal : copy.sourcePage}<ExternalLinkIcon aria-hidden="true" />
        </Button>
        {#if publication.campusReport}
          {@const report = publication.campusReport}
          <a href={report.url} target="_blank" rel="noreferrer noopener" class="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm text-primary-text hover:underline">
            <span class="font-medium">{copy.campusReport}</span>
            <span class="min-w-0 [overflow-wrap:anywhere]">{report.source}</span>
            <time datetime={report.publishedAt.toISOString()} class="text-muted-foreground">{formatShanghaiDate(report.publishedAt)}</time>
            <ExternalLinkIcon class="size-4 shrink-0" aria-hidden="true" />
          </a>
        {/if}
      </footer>
    {/if}
    {#if revision.objects.length > 0}
      <Separator />
      <section class="min-w-0" aria-label={copy.attachments}>
        <h2 class="section-heading flex items-baseline gap-2">{copy.attachments}<span class="text-sm font-normal tabular-nums text-muted-foreground">{revision.objects.length}</span></h2>
        <ul class="mt-1 divide-y">
          {#each revision.objects as object, index (`${object.kind}:${object.sha256}`)}
            <li class="min-w-0">
              <a class="group flex min-h-12 items-center gap-3 rounded-sm py-3 text-primary-text" href={object.url} download={object.filename ?? true}>
                <span class="min-w-0 flex-1 text-pretty text-sm leading-relaxed underline-offset-4 group-hover:underline [overflow-wrap:anywhere]">{object.filename || copy.attachmentNumber.replace("{number}", String(index + 1))}</span>
                <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{formatBytes(object.size)}</span>
                <Download class="size-4 shrink-0" aria-hidden="true" />
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if articleInformation.length > 0}
      <Separator />
        <section class="grid min-w-0 gap-3" aria-label={copy.articleInformation}>
        <h2 class="section-heading">{copy.articleInformation}</h2>
          <dl class="grid min-w-0 gap-x-8 text-sm sm:grid-cols-2">
          {#each articleInformation as [label, value] (label)}
              <div class="academic-fact-row"><dt class="text-muted-foreground">{label}</dt><dd class="min-w-0 [overflow-wrap:anywhere]">{value}</dd></div>
          {/each}
        </dl>
      </section>
    {/if}
    {#if publication.alsoPublishedIn.length > 0}
      <Separator />
        <section class="grid min-w-0 gap-3" aria-label={copy.alsoPublishedIn}>
        <h2 class="section-heading">{copy.alsoPublishedIn}</h2>
        <ul class="grid min-w-0 gap-2">
          {#each publication.alsoPublishedIn as sibling (sibling.id)}
              <li class="min-w-0"><a class="text-sm text-primary-text hover:underline [overflow-wrap:anywhere]" href={publicationDetailHref(sibling.id, returnHref, publication.publicationType)}>{sibling.source.name}</a></li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
</CollectionPage>
</div>
