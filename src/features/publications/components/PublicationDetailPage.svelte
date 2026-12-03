<script lang="ts">
import Download from "@lucide/svelte/icons/download";
import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import RenderedMarkdown from "#lib/components/RenderedMarkdown.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { formatShanghaiDate } from "#lib/time/shanghai-format.js";
import { publicationAttributionValue } from "@/features/publications/lib/publication-attribution";
import {
  publicationDetailHref,
  publicationReturnHref,
} from "@/features/publications/lib/publication-page-navigation";
import { page } from "$app/state";
import type { PageServerData } from "../../../routes/news/[id]/$types";
import PublicationTypeBadge from "./PublicationTypeBadge.svelte";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  data,
  copy,
  readOnly = false,
  readOnlyReason = "",
}: {
  data: Pick<PageServerData, "publication">;
  copy: PublicationPageCopy;
  readOnly?: boolean;
  readOnlyReason?: string;
} = $props();
const publication = $derived(data.publication);
const revision = $derived(publication.revision);
const returnHref = $derived(
  publicationReturnHref(page.url.searchParams.get("from")),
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

<svelte:head><title>{revision.title} - {copy.title}</title></svelte:head>

<CollectionPage
  headerClass="min-w-0"
  title={revision.title}
  titleClass="[overflow-wrap:anywhere]"
  width="reading"
>
  {#snippet belowTitle()}
    <div class="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
      <PublicationTypeBadge type={publication.publicationType} copy={copy} />
      <a class="min-w-0 hover:underline" href={`/news?source=${encodeURIComponent(publication.source.id)}`}>{publication.source.name}</a>
      {#if revision.publishedAt}<span>{copy.publishedAt}: {formatShanghaiDate(revision.publishedAt)}</span>{/if}
      {#if revision.updatedAtSource && (!revision.publishedAt || formatShanghaiDate(revision.updatedAtSource) !== formatShanghaiDate(revision.publishedAt))}
        <span>{copy.updatedAt}: {formatShanghaiDate(revision.updatedAtSource)}</span>
      {/if}
    </div>
    {#if revision.summary.length > 160}
      <Collapsible class="mt-3 min-w-0">
              <CollapsibleTrigger class="text-sm text-muted-foreground underline underline-offset-4">{copy.showSummary}</CollapsibleTrigger>
              <CollapsiblePanel><p class="mt-3 min-w-0 max-w-prose text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{revision.summary}</p></CollapsiblePanel>
      </Collapsible>
    {:else if revision.summary}
            <p class="mt-4 min-w-0 max-w-prose text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{revision.summary}</p>
    {/if}
  {/snippet}

    <div class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      <RenderedMarkdown class="publication-body min-w-0 text-base [--paragraph-indent:0]" html={data.publication.renderedBodyHtml} emptyLabel={copy.noBody} />
    {#if revision.sourcePageUrl}
      <footer class="flex flex-wrap items-center gap-x-3 border-t pt-3">
        <Button href={readOnly ? undefined : revision.sourcePageUrl} disabled={readOnly}
          variant="link" size="action" class="px-0 text-primary-text"
          aria-describedby={readOnly ? "demo-news-external-unavailable" : undefined}
          target={readOnly ? undefined : "_blank"} rel="noreferrer noopener">
          {copy.sourcePage}<ExternalLinkIcon aria-hidden="true" />
        </Button>
        {#if readOnly}<span id="demo-news-external-unavailable" class="sr-only">{readOnlyReason}</span>{/if}
      </footer>
    {/if}
    {#if revision.objects.length > 0}
      <Separator />
        <section class="grid min-w-0 gap-3" aria-label={copy.attachments}>
        <h2 class="section-heading">{copy.attachments}</h2>
        <ul class="grid min-w-0 gap-3">
          {#each revision.objects as object, index (`${object.kind}:${object.sha256}`)}
            <li class="min-w-0">
                <a class="inline-flex max-w-full min-w-0 flex-wrap items-center gap-2 text-primary-text hover:underline" href={object.url} download={object.filename ?? true}>
                <span class="min-w-0 [overflow-wrap:anywhere]">{object.filename || object.altText || copy.attachmentNumber.replace("{number}", String(index + 1))}</span>
                  <span class="text-xs text-muted-foreground [overflow-wrap:anywhere]">{object.contentType} · {Math.ceil(object.size / 1024)} KB</span>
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
          <dl class="grid min-w-0 gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          {#each articleInformation as [label, value] (label)}
              <div class="flex min-w-0 flex-wrap gap-x-2"><dt>{label}</dt><dd class="min-w-0 [overflow-wrap:anywhere]">{value}</dd></div>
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
              <li class="min-w-0"><a class="text-sm text-primary-text hover:underline [overflow-wrap:anywhere]" href={publicationDetailHref(sibling.id, returnHref)}>{sibling.source.name}</a></li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
</CollectionPage>
