<script lang="ts">
import RoomMapLookupPage from "@/features/catalog/components/RoomMapLookupPage.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<RoomMapLookupPage
  locale={data.locale}
  buildings={data.buildings}
  copy={data.copy}
  initialRoom={data.initialRoom}
  initialMap={data.initialMap}
/>
