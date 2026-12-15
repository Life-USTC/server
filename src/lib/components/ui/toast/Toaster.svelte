<script lang="ts">
  import { Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle } from "@ui-sdk/svelte/toast";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import OctagonXIcon from "@lucide/svelte/icons/octagon-x";
  import { resolveMobileToastBottomOffset } from "#lib/components/shell/layout-shell.js";
</script>

<ToastRegion
  align="end"
  side="bottom"
  class="shell-toaster"
  style={`--shell-toast-without-primary: ${resolveMobileToastBottomOffset(false)}; --shell-toast-with-primary: ${resolveMobileToastBottomOffset(true)}`}
>
  {#snippet children(notification)}
    {@const iconClass = ["size-4 shrink-0", notification.action && "mt-0.5 @max-[12rem]/notification:hidden"]}
    <Toast class={[
      "flex gap-2 rounded-lg border bg-popover text-sm text-popover-foreground shadow-md",
      notification.action
        ? "@container/notification pointer-events-auto max-h-[65dvh] items-start overflow-y-auto p-3"
        : "items-center p-4",
    ]}>
      {#if notification.type === "error"}
        <OctagonXIcon class={iconClass} aria-hidden="true" />
      {:else if notification.type === "success"}
        <CircleCheckIcon class={iconClass} aria-hidden="true" />
      {/if}
      <div class="grid min-w-0 gap-1">
        <ToastTitle class={["min-w-0 [overflow-wrap:anywhere]", !notification.action && "line-clamp-3"]} />
        {#if notification.description != null}
          <ToastDescription class="text-muted-foreground [overflow-wrap:anywhere]" />
        {/if}
        {#if notification.action}
          <ToastAction class="inline-flex min-h-11 w-fit max-w-full items-center rounded text-start font-medium text-primary-text underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring" />
        {/if}
      </div>
    </Toast>
  {/snippet}
</ToastRegion>

<style>
  :global(.shell-toaster) {
    position: fixed;
    inset: auto 24px 24px auto;
    display: flex;
    flex-direction: column-reverse;
    gap: 0.5rem;
    width: 22rem;
    max-width: calc(100vw - 2rem);
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    pointer-events: none;
  }

  @media (max-width: 600px) {
    :global(.shell-toaster) {
      right: 1rem;
      bottom: var(--shell-toast-without-primary);
    }
  }

  @media (max-width: 1023px) {
    :global(html:has([data-mobile-primary-navigation]) .shell-toaster) {
      bottom: var(--shell-toast-with-primary);
    }
  }
</style>
