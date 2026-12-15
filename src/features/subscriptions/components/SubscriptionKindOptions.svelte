<script lang="ts">
import { Radio, RadioGroup } from "@ui-sdk/svelte/radio";
import {
  type SubscriptionKind,
  subscriptionKindSchema,
} from "@/features/subscriptions/lib/subscription-kind";

let {
  value = $bindable(),
  copy,
  disabled = false,
}: {
  value: string | null;
  copy: Record<SubscriptionKind, string> & { title: string };
  disabled?: boolean;
} = $props();
</script>

<RadioGroup
  required
  aria-label={copy.title}
  bind:value
  {disabled}
  class="grid min-w-0 grid-cols-1 gap-1 rounded-xl bg-muted p-1 @min-[16rem]/dialog:grid-cols-3"
>
  {#each subscriptionKindSchema.options as option (option)}
    <Radio
      value={option}
      class="min-h-11 min-w-0 rounded-lg px-1 text-sm font-medium text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-checked:bg-background data-checked:font-semibold data-checked:text-foreground data-checked:shadow-sm data-checked:ring-1 data-checked:ring-border dark:data-checked:bg-accent"
    >
      {copy[option]}
    </Radio>
  {/each}
</RadioGroup>
