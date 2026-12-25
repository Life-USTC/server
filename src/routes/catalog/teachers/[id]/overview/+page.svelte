<script lang="ts">
import Introduction from "../introduction/+page.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<Introduction {data} />
