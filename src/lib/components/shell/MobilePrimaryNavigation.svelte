<script lang="ts">
import { primaryDestination } from "./navigation-scopes";
import type { ShellLink } from "./types";

let {
  links,
  pathname,
  label,
}: { links: ShellLink[]; pathname: string; label: string } = $props();

const item =
  "flex min-h-[44px] min-w-0 items-center justify-center gap-1 rounded-md text-xs text-muted-foreground @min-[19rem]/primary:flex-col";
</script>

<nav
  aria-label={label}
  data-mobile-primary-navigation
  class="@container/primary sticky bottom-0 z-30 shrink-0 border-t bg-background/95 px-[min(0.5rem,8px)] pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
>
  <div class="grid min-h-[calc(3rem-1px)] grid-cols-2 gap-1 @min-[19rem]/primary:grid-cols-4 @min-[19rem]/primary:gap-2">
    {#each links as link (link.id)}
      {#snippet content()}
        {#if link.icon}
          {@const Icon = link.icon}
          <Icon class="size-5 shrink-0 @max-[19rem]/primary:size-[min(1rem,24px)] @max-[11rem]/primary:hidden" aria-hidden="true" />
        {/if}
        <span>{link.label}</span>
      {/snippet}
      {#if link.disabledReason}
        <button type="button" disabled title={link.disabledReason} class={item}>
          {@render content()}
        </button>
      {:else}
        <a
          href={link.href}
          aria-current={primaryDestination(pathname) === link.id
            ? pathname === link.href ? "page" : "location"
            : undefined}
          class="{item} aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground aria-[current=location]:bg-accent aria-[current=location]:font-medium aria-[current=location]:text-accent-foreground"
        >
          {@render content()}
        </a>
      {/if}
    {/each}
  </div>
</nav>
