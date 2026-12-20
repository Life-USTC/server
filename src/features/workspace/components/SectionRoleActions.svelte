<script lang="ts">
import PencilIcon from "@lucide/svelte/icons/pencil";
import UserMinusIcon from "@lucide/svelte/icons/user-minus";
import { toast } from "@ui-sdk/svelte/toast";
import { Button } from "#lib/components/ui/button/index.js";
import SubscriptionCancelDialog from "@/features/subscriptions/components/SubscriptionCancelDialog.svelte";
import { removeSubscribedSectionIds } from "@/features/subscriptions/lib/subscription-import-client";
import type {
  SignedWorkspaceData,
  SubscribedSection,
} from "@/features/workspace/lib/workspace-controller-types";
import { invalidateAll } from "$app/navigation";
import SubscriptionKindDialog from "./SubscriptionKindDialog.svelte";

let {
  signedData,
  section,
}: {
  signedData: SignedWorkspaceData<"subscriptions">;
  section: SubscribedSection;
} = $props();
const copy = $derived(signedData.copy.subscriptions);
const name = $derived(section.course.namePrimary || section.code);
let editing = $state(false);
let removing = $state(false);
async function remove() {
  try {
    await removeSubscribedSectionIds({
      sectionIds: [section.id],
      errorMessage: copy.optOutError,
    });
  } catch {
    return false;
  }
  try {
    await invalidateAll();
    toast.success(copy.optOutSuccessDescription);
  } catch {
    toast.error(copy.bulkImport.refreshFailed);
  }
  return true;
}
</script>

<div class="flex min-w-0 max-w-full flex-wrap items-center" role="group" aria-label={name}>
  <Button variant="outline" size="sm" class="h-auto min-h-11 min-w-0 max-w-full gap-1 whitespace-normal [overflow-wrap:anywhere] md:min-h-9"
    aria-label={copy.kindEditor.title + " · " + copy.kindEditor[section.kind]} onclick={() => editing = true}>
    <PencilIcon class="size-3.5" aria-hidden="true" />{copy.kindEditor[section.kind]}
  </Button>
  <Button variant="ghost" size="icon" class="size-11 md:size-9" aria-label={copy.unsubscribe} title={copy.unsubscribe} onclick={() => removing=true}>
    <UserMinusIcon aria-hidden="true" />
  </Button>
</div>
{#if editing}
  <SubscriptionKindDialog {section} copy={copy.kindEditor} onClose={() => editing=false} />
{/if}
{#if removing}
  <SubscriptionCancelDialog bind:open={removing} {name} {copy} onconfirm={remove} />
{/if}
