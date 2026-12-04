<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import DemoNotice from "@/features/demo/components/DemoNotice.svelte";
import RoomMapPreview from "@/features/rooms/components/RoomMapPreview.svelte";
import type { PageData } from "./$types";
export let data: PageData;
</script>

<svelte:head><title>{data.map.code} - Life@USTC</title></svelte:head>
<CollectionPage width="content" panel={false} eyebrow={data.locale === "en-us" ? "Classroom" : "教室"} title={data.map.code}>
  {#if data.demo}<DemoNotice demo={data.demo} locale={data.locale} />{/if}
  <RoomMapPreview code={data.map.code} initialMap={data.map} copy={data.copy} locale={data.locale} pageDemo={data.demo} inline showHeading={false} className="w-full" />
</CollectionPage>
