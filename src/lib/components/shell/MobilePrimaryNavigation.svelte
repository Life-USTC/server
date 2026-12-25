<script lang="ts">
import { keepCurrentModule } from "./navigation";
import type { ShellLink } from "./types";

let {
  links,
  pathname,
  activeArea,
  label,
}: {
  links: ShellLink[];
  pathname: string;
  activeArea: string | null;
  label: string;
} = $props();

const item =
  "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-xs text-muted-foreground";
</script>

<nav
  aria-label={label}
  data-mobile-primary-navigation
  class="@container/primary sticky bottom-0 z-30 shrink-0 border-t bg-background/95 px-[min(0.5rem,8px)] pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
>
  <div class="grid min-h-[calc(3rem-1px)] grid-cols-5 gap-0.5 @min-[23rem]/primary:gap-1">
    {#each links as link (link.id)}
      {#snippet content()}
        {#if link.icon}
          {@const Icon = link.icon}
          <Icon class="size-5 shrink-0 @max-[19rem]/primary:size-[min(1rem,24px)] @max-[15rem]/primary:size-6" aria-hidden="true" />
        {/if}
        <span class="max-w-full text-balance text-center leading-tight [overflow-wrap:anywhere] @max-[15rem]/primary:sr-only">{link.label}</span>
      {/snippet}
      {#if link.disabledReason}
        <button type="button" disabled title={link.disabledReason} class={item}>
          {@render content()}
        </button>
      {:else}
        <a
          href={link.href} onclickcapture={keepCurrentModule}
          aria-current={activeArea === link.id
            ? pathname === link.href.split("?")[0] ? "page" : "location"
            : undefined}
          class="{item} aria-[current=page]:bg-primary-text/10 aria-[current=page]:font-semibold aria-[current=page]:text-primary-text aria-[current=location]:bg-primary-text/10 aria-[current=location]:font-semibold aria-[current=location]:text-primary-text"
        >
          {@render content()}
        </a>
      {/if}
    {/each}
  </div>
</nav>
