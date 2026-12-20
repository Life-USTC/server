<script lang="ts">
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import { Button } from "#lib/components/ui/button/index.js";
import { directoryHref } from "@/lib/navigation/directory";
import { page } from "$app/state";

let { title, description = "" }: { title: string; description?: string } =
  $props();
const shell = getShellCopy();
const labels = $derived(shell().shell.directory);
const list = $derived(page.url.searchParams.get("list"));
const isFiltered = $derived(
  [...page.url.searchParams].some(
    ([key, value]) =>
      value &&
      !["list", "sort", "order", "groupBy", "page", "calendarLink"].includes(
        key,
      ),
  ),
);
</script>

{#if list && !isFiltered}
  <CollectionEmpty title={list==="saved"?labels.empty:labels.emptyJoined} description={list==="saved"?labels.emptyHint:labels.joinHint}>
    <Button variant="outline" href={directoryHref(page.url,{list:null,groupBy:null,calendarLink:null})}>{labels.browse}</Button>
  </CollectionEmpty>
{:else}
  <CollectionEmpty {title} {description} />
{/if}
