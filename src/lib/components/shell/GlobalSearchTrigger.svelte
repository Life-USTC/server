<script lang="ts">
import SearchIcon from "@lucide/svelte/icons/search";
import { toolbarFieldClass } from "#lib/components/toolbar-control.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Kbd from "#lib/components/ui/kbd/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";

let {
  copy,
  onOpen,
  pending,
  shortcutLabel,
  signedIn,
}: {
  copy: LayoutCopy["globalSearch"];
  onOpen: () => void;
  shortcutLabel: string;
  pending: boolean;
  signedIn: boolean;
} = $props();
</script>

<div class="search-slot compact-toolbar @container/search flex min-w-0 flex-1 justify-end">
  <Button
    aria-label={copy.openSearch}
    aria-haspopup="dialog"
    aria-busy={pending}
    title={copy.openSearch}
    class="{toolbarFieldClass} w-full max-w-sm justify-start gap-2 px-3 text-muted-foreground lg:max-w-md @min-[10rem]/search:mx-auto @max-[10rem]/search:size-11 @max-[10rem]/search:justify-center @max-[10rem]/search:p-0"
    onclick={onOpen}
    variant="outline"
  >
    {#if pending}
      <Spinner class="size-4 shrink-0" />
    {:else}
      <SearchIcon class="shrink-0" aria-hidden="true" />
    {/if}
    <span class="truncate @max-[10rem]/search:hidden">{signedIn ? copy.placeholderSignedIn : copy.placeholder}</span>
    <span class="ml-auto hidden items-center @min-[15rem]/search:inline-flex">
      <Kbd.Root>{shortcutLabel}</Kbd.Root>
    </span>
  </Button>
</div>

<style>
  @container search (width < 10rem) {
    .search-slot :global(button) {
      min-width: 44px;
      min-height: 44px;
      max-width: 56px;
      max-height: 56px;
    }
  }
</style>
