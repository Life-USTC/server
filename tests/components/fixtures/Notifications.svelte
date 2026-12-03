<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy } from "svelte";
import Toaster from "#lib/components/ui/toast/Toaster.svelte";

let { mobileNavigation = false }: { mobileNavigation?: boolean } = $props();
onDestroy(() => toast.dismiss());
</script>

<button onclick={() => toast.success("Saved changes")}>Save</button>
{#if mobileNavigation}
  <nav data-mobile-primary-navigation aria-label="Primary" style="position: fixed; bottom: 0; height: 4rem; width: 100%;">Primary navigation</nav>
{/if}
<Toaster />
