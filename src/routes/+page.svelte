<script lang="ts">
import PageLayout from "#lib/components/PageLayout.svelte";
import HomePageController from "@/features/workspace/components/HomePageController.svelte";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();

const overviewWeek = $derived(page.url.searchParams.get("overviewWeek"));
</script>

<PageLayout>
  <HomePageController {data} {overviewWeek} />
</PageLayout>
