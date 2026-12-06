<script lang="ts">
import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
import type { Snippet } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { afterNavigate } from "$app/navigation";

let {
  title,
  open = $bindable(false),
  count = 0,
  onintent,
  children,
  actions,
}: {
  title: string;
  open?: boolean;
  count?: number;
  onintent?: () => void;
  children: Snippet;
  actions: Snippet;
} = $props();
afterNavigate(({ shallow, type }) => {
  if (!shallow || type !== "goto") open = false;
});
</script>

<Dialog.Root bind:open>
  <Dialog.Trigger onpointerenter={onintent} onfocus={onintent}>
    {#snippet render({ props })}
      <Button {...props} variant="outline" class="max-md:px-3" icon={SlidersHorizontal}>
        <span class="max-md:sr-only">{title}</span>{#if count}<span class="text-xs tabular-nums">{count}</span>{/if}
      </Button>
    {/snippet}
  </Dialog.Trigger>
  <Dialog.Content class="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
    <Dialog.Header class="shrink-0 border-b p-4 pr-14"><Dialog.Title>{title}</Dialog.Title></Dialog.Header>
    <div class="grid min-h-0 gap-5 overflow-y-auto p-4">{@render children()}</div>
    <div class="flex shrink-0 items-center justify-end gap-2 border-t p-4">{@render actions()}</div>
  </Dialog.Content>
</Dialog.Root>
