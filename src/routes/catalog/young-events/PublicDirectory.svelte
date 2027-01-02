<script lang="ts">
import { activityRowId } from "@/features/activities/lib/directory-display";
import type { ActivityDirectoryRow } from "@/features/activities/server/directory";
import YoungEventsPage from "@/features/young/components/YoungEventsPage.svelte";
import { createEndlessList } from "@/lib/navigation/endless-list.svelte";
import { page } from "$app/state";
import type { PageData as DirectoryData } from "./$types";

type PageData = Extract<DirectoryData, { selection: null }>;

let { data }: { data: PageData } = $props();
const feed = createEndlessList<PageData, ActivityDirectoryRow>({
  source: () => data,
  select: (value) => ({ items: value.data, ...value.pagination }),
  key: activityRowId,
  pageHref: (next) => {
    const query = new URLSearchParams(page.url.search);
    query.set("page", String(next));
    return `${page.url.pathname}?${query}`;
  },
});
</script>

<YoungEventsPage
  categories={data.categories}
  copy={data.copy}
  data={feed.items}
  endless={feed}
  tableFilters={data.tableFilters}
  organizers={data.organizers}
  source={data.source}
  view={data.view}
/>
