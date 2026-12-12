<script lang="ts">
import Plus from "@lucide/svelte/icons/plus";
import { onMount } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
export let label: string;
export let disabled = false;
export let onclick: () => void;
let ready = false;
onMount(() => {
  ready = true;
});
</script>

  <Button
    aria-label={label}

    disabled={!ready || disabled}
    title={undefined}
    {onclick}
  >
    <Plus aria-hidden="true" />
    <span>{label}</span>
  </Button>
