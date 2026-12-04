<script lang="ts">
import SignInButton from "#lib/components/SignInButton.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type {
  DescriptionCopy,
  DescriptionViewer,
} from "./description-component-types";

export let copy: DescriptionCopy;
export let showTitle = true;
export let showAction = true;
export let editing: boolean;
export let onStartEdit: () => void;
export let viewer: DescriptionViewer;
</script>

{#if showTitle || showAction}
  <div
    class="flex flex-wrap items-start gap-3"
    class:justify-between={showTitle}
  >
    <div class="grid min-w-0 gap-1">
      {#if showTitle}
        <h3 class="min-w-0 break-words text-base font-medium leading-snug">
          {copy.title}
        </h3>
      {/if}
    </div>
    {#if showAction}
      {#if viewer.isAuthenticated && !viewer.isSuspended && !editing}
        <Button
          data-testid="description-edit"
          variant="outline"
          onclick={onStartEdit}
        >
          {copy.edit}
        </Button>
      {:else if !viewer.isAuthenticated}
        <SignInButton
          data-testid="description-edit-login"
          variant="secondary"
        >
          {copy.loginToEdit}
        </SignInButton>
      {/if}
    {/if}
  </div>
{/if}
