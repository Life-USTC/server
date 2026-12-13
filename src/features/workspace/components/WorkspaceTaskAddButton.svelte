<script lang="ts">
import Plus from "@lucide/svelte/icons/plus";
import { onMount } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";

let {
  label,
  disabled = false,
  compact = false,
  onclick,
}: {
  label: string;
  disabled?: boolean;
  compact?: boolean;
  onclick: () => void;
} = $props();

let ready = $state(false);
onMount(() => {
  ready = true;
});
</script>

<Button
  type="button"
  aria-label={label}
  title={compact ? label : undefined}
  class={compact ? "max-sm:size-11 max-sm:p-0" : undefined}
  disabled={!ready || disabled}
  {onclick}
>
  <Plus aria-hidden="true" />
  <span class={compact ? "max-sm:hidden" : undefined}>{label}</span>
</Button>
