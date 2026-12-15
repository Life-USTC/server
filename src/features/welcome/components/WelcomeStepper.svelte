<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import {
  WELCOME_STEPS,
  type WelcomeStep,
} from "@/features/welcome/lib/welcome-steps";
import { formatMessage } from "@/shared/lib/format-message";
import type { WelcomeCopy } from "./welcome-component-types";

let { step, copy }: { step: WelcomeStep; copy: WelcomeCopy } = $props();

const current = $derived(WELCOME_STEPS.indexOf(step));
const progress = $derived(
  formatMessage(copy.stepProgress, {
    current: current + 1,
    total: WELCOME_STEPS.length,
  }),
);
const labels = $derived({
  profile: copy.stepProfile,
  subscriptions: copy.stepSubscriptions,
  finish: copy.stepFinish,
});
</script>

<nav class="@container" aria-label={progress}>
  <p class="mb-2 text-xs font-medium text-muted-foreground @xs:sr-only">{progress}</p>
  <ol class="grid grid-cols-3 gap-2">
    {#each WELCOME_STEPS as id, index (id)}
      <li aria-current={index === current ? "step" : undefined}>
        <span
          aria-hidden="true"
          class="block h-1 rounded-full {index <= current ? 'bg-primary-text' : 'bg-muted'}"
        ></span>
        <span class="sr-only @xs:not-sr-only @xs:mt-2 @xs:flex @xs:items-center @xs:gap-1.5 @xs:text-sm {index === current ? 'font-medium' : 'text-muted-foreground'}">
          {#if index < current}
            <Check aria-hidden="true" class="size-3.5 shrink-0 text-primary-text" />
          {/if}
          {labels[id]}
        </span>
      </li>
    {/each}
  </ol>
</nav>
