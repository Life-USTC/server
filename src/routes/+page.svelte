<script lang="ts">
import PageLayout from "#lib/components/PageLayout.svelte";
import HomePageController from "@/features/workspace/components/HomePageController.svelte";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();

const overviewWeek = $derived(page.url.searchParams.get("overviewWeek"));
const site = $derived(
  JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: data.socialMetadata.siteName,
    url: data.socialMetadata.canonicalUrl,
  }).replaceAll("<", "\\u003c"),
);
</script>

<svelte:head>
  <svelte:element this={"script"} type="application/ld+json">{site}</svelte:element>
</svelte:head>

<PageLayout>
  <HomePageController {data} {overviewWeek} />
</PageLayout>
