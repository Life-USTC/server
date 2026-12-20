<script lang="ts">
import PersonalDirectoryPage from "@/features/saved-items/components/PersonalDirectoryPage.svelte";
import type { PageData } from "./$types";
import PublicDirectory from "./PublicDirectory.svelte";

let { data }: { data: PageData } = $props();
</script>

{#if data.selection}
  <PersonalDirectoryPage selection={data.selection} />
{:else}
  <PublicDirectory {data} />
{/if}
