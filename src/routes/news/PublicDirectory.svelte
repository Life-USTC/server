<script lang="ts">
import PublicationListPage from "@/features/publications/components/PublicationListPage.svelte";
import { publicationListHref } from "@/features/publications/lib/publication-page-navigation";
import { createEndlessList } from "@/lib/navigation/endless-list.svelte";
import type { PageData as DirectoryData } from "./$types";

type PageData = Extract<DirectoryData, { selection: null }>;

let { data }: { data: PageData } = $props();
const feed = createEndlessList({
  source: () => data,
  select: (value) => ({
    items: value.publications.data,
    ...value.publications.pagination,
  }),
  key: (row) => row.id,
  pageHref: (next) => publicationListHref(data.filters, next),
});
const listData = $derived({
  ...data,
  publications: { ...data.publications, data: feed.items },
});
const account = $derived(
  data.filters.source?.length === 1 &&
    !data.filters.query &&
    !data.filters.keyword &&
    data.filters.type === "news" &&
    (!data.filters.organizationLevel ||
      data.filters.organizationLevel.includes("wechat"))
    ? data.sourceOptions.find(
        (source) =>
          source.organizationLevel === "wechat" &&
          source.id === data.filters.source?.[0],
      )
    : undefined,
);
</script>

<svelte:head>
  {#if account}
    <link
      rel="alternate"
      type="application/rss+xml"
      title={account.name}
      href={`/news/sources/${encodeURIComponent(account.id)}/feed.xml`}
    />
  {/if}
</svelte:head>

<PublicationListPage data={listData} copy={data.copy} endless={feed} />
