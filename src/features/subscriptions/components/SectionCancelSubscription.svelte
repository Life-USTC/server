<script lang="ts">
import { onDestroy } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type { SectionSubscriptionCopy } from "@/features/section-detail/server/section-detail-page-copy";
import { enhance, type SubmitFunction } from "$app/forms";
import { createSubscriptionConfirmationAction } from "../lib/subscription-confirmation-action";
import SubscriptionCancelDialog from "./SubscriptionCancelDialog.svelte";

let {
  copy,
  name,
  label,
  pending,
  action,
}: {
  copy: SectionSubscriptionCopy;
  name: string;
  label: string;
  pending: boolean;
  action: SubmitFunction;
} = $props();
let open = $state(false);
let form: HTMLFormElement;
const confirmation = createSubscriptionConfirmationAction(() => action);
onDestroy(() => confirmation.dispose());
</script>
<form
  bind:this={form}
  class="grid min-w-0"
  method="POST"
  action="?/unsubscribe"
  use:enhance={confirmation.submit}
>
  <Button variant="outline" disabled={pending} aria-haspopup="dialog" onclick={() => { open = true; }}>
    {label}
  </Button>
</form>
<SubscriptionCancelDialog bind:open {name} {copy} onconfirm={() => confirmation.confirm(form)} />
