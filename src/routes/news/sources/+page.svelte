<script lang="ts">
import PublicationSourceDirectoryPage from "@/features/publications/components/PublicationSourceDirectoryPage.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <link
    rel="alternate"
    type="text/x-opml"
    title={data.copy.organizationLevelLabels.wechat}
    href="/news/sources/wechat.opml"
  />
</svelte:head>

<PublicationSourceDirectoryPage data={data} copy={data.copy} />
