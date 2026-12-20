<script lang="ts">
import Notifications from "../notifications/+page.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<Notifications {data} />
