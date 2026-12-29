<script lang="ts">
import PublicDirectory from "../PublicDirectory.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>长时间活动 - Life@USTC</title></svelte:head>
<PublicDirectory {data} />
