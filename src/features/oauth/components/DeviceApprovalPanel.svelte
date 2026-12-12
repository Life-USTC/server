<script lang="ts">
import CheckCircle from "@lucide/svelte/icons/check-circle";
import { Button } from "#lib/components/ui/button/index.js";
import { enhance } from "$app/forms";
import type {
  DeviceApprovalRequest,
  DeviceCopy,
  DeviceDecisionAction,
} from "./device-component-types";

export let approvalRequest: DeviceApprovalRequest;
export let copy: DeviceCopy;
export let deviceDecisionAction: DeviceDecisionAction;
export let pendingDecision: "approve" | "deny" | null;

$: clientRequestParts = copy.deviceClientRequest.split("{app}");
</script>

<p class="rounded-lg bg-subtle p-3 text-sm [overflow-wrap:anywhere]">
  {clientRequestParts[0] ?? ""}<strong>{approvalRequest.clientName}</strong>{clientRequestParts[1] ?? ""}
</p>

{#if approvalRequest.scopes.length > 0}
  <section class="grid gap-2">
    <h2 class="font-medium text-sm">{copy.deviceRequestedPermissions}</h2>
    <ul class="list-disc space-y-1 ps-5 text-sm [overflow-wrap:anywhere]">
      {#each approvalRequest.scopes as scope (scope.value)}
        <li>{scope.label}</li>
      {/each}
    </ul>
  </section>
{/if}

{#if approvalRequest.resources.length > 0}
  <section class="grid gap-2">
    <h2 class="font-medium text-sm">{copy.deviceRequestedResources}</h2>
    <ul class="list-disc space-y-1 ps-5 font-mono text-muted-foreground text-xs [overflow-wrap:anywhere]">
      {#each approvalRequest.resources as resource (resource)}
        <li>{resource}</li>
      {/each}
    </ul>
  </section>
{/if}

<div class="grid grid-cols-2 gap-2">
  <form method="POST" action="?/deny" use:enhance={deviceDecisionAction("deny")}>
    <input type="hidden" name="userCode" value={approvalRequest.userCode} />
    <Button loading={pendingDecision === "deny"} class="w-full" disabled={Boolean(pendingDecision)} type="submit" variant="outline">
      {copy.deviceDeny}
    </Button>
  </form>
  <form method="POST" action="?/approve" use:enhance={deviceDecisionAction("approve")}>
    <input type="hidden" name="userCode" value={approvalRequest.userCode} />
    <Button loading={pendingDecision === "approve"} icon={CheckCircle} class="w-full" disabled={Boolean(pendingDecision)} type="submit">
      {copy.deviceApprove}
    </Button>
  </form>
</div>
