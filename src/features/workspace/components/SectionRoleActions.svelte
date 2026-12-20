<script lang="ts">
import PencilIcon from "@lucide/svelte/icons/pencil";
import { Button } from "#lib/components/ui/button/index.js";
import type {
  SignedWorkspaceData,
  SubscribedSection,
} from "@/features/workspace/lib/workspace-controller-types";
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
</script>

<div class="flex min-w-0 max-w-full flex-wrap items-center" role="group" aria-label={name}>
  <Button variant="outline" size="sm" class="h-auto min-h-11 min-w-0 max-w-full gap-1 whitespace-normal [overflow-wrap:anywhere] md:min-h-9"
    aria-label={copy.kindEditor.title + " · " + copy.kindEditor[section.kind]} onclick={() => editing = true}>
    <PencilIcon class="size-3.5" aria-hidden="true" />{copy.kindEditor[section.kind]}
  </Button>
</div>
{#if editing}
  <SubscriptionKindDialog {section} copy={copy.kindEditor} onClose={() => editing=false} />
{/if}
