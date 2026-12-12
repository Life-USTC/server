<script lang="ts">
import type { PageData } from "./$types";
import McpUsagePage from "./McpUsagePage.svelte";
export let data: PageData;
</script>


  <McpUsagePage {data} />
