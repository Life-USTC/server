<script lang="ts">
import Notifications from "../notifications/+page.svelte";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();
</script>

{#if form?.error}<p role="alert" class="text-sm text-destructive-text">{form.error}</p>{/if}
<Notifications {data} />
