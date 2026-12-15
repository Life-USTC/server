<script lang="ts">
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import type { Snippet } from "svelte";
import type { ModelIconName } from "#lib/model-icons.js";
import MobileListCard from "./MobileListCard.svelte";
import ModelIcon from "./ModelIcon.svelte";
import * as Item from "./ui/item/index.js";

let {
  href,
  name,
  model,
  title,
  count,
  countLabel,
  countHref,
  countModel,
  children,
}: {
  href: string;
  name: string;
  model: ModelIconName;
  title?: Snippet;
  count: number;
  countLabel: string;
  countHref?: string;
  countModel: ModelIconName;
  children: Snippet;
} = $props();
</script>

<MobileListCard class="relative flex-nowrap items-center">
  <Item.Content class="min-w-0">
    <a class="record-title after:absolute after:inset-0 hover:underline" {href}>
      <ModelIcon {model} />{#if title}{@render title()}{:else}{name}{/if}
    </a>
    {@render children()}
  </Item.Content>
  <Item.Actions class="relative max-w-[45%] tabular-nums">
    {#if countHref}
      <a
        class="flex min-h-11 min-w-11 items-center justify-end gap-1 text-end text-primary-text underline-offset-4 hover:underline"
        href={countHref}
        aria-label={`${name} · ${countLabel} ${count}`}
      >
        <span><ModelIcon model={countModel} />{countLabel} {count}</span>
        <ChevronRight aria-hidden="true" class="size-4 shrink-0" />
      </a>
    {:else}
      <span class="text-muted-foreground">{countLabel} {count}</span>
    {/if}
  </Item.Actions>
</MobileListCard>
