<script lang="ts">
import PageHeader from "#lib/components/PageHeader.svelte";
import * as Card from "#lib/components/ui/card/index.js";
import type { SubmitFunction } from "$app/forms";
import DeviceApprovalPanel from "./DeviceApprovalPanel.svelte";
import DeviceCodeForm from "./DeviceCodeForm.svelte";
import DeviceErrorPanel from "./DeviceErrorPanel.svelte";
import DeviceResultPanel from "./DeviceResultPanel.svelte";
import type {
  DeviceApprovalRequest,
  DeviceCopy,
} from "./device-component-types";

type OAuthDevicePageData = {
  code?: string;
  copy: DeviceCopy;
  reason?: string;
  request?: DeviceApprovalRequest;
  result?: string;
  state: string;
  title?: string;
};

export let data: OAuthDevicePageData;

let pendingDecision: "approve" | "deny" | null = null;
let deviceResult: "approved" | "denied" = "denied";

function deviceDecisionAction(decision: "approve" | "deny"): SubmitFunction {
  return () => {
    pendingDecision = decision;
    return async ({ update }) => {
      try {
        await update({ navigate: false, reset: false });
      } finally {
        pendingDecision = null;
      }
    };
  };
}

$: approvalRequest = data.state === "approval" ? data.request : null;
$: deviceResult = data.result === "approved" ? "approved" : "denied";
$: title = approvalRequest
  ? data.copy.deviceApproveTitle
  : data.state === "result"
    ? deviceResult === "approved"
      ? data.copy.deviceApprovedTitle
      : data.copy.deviceDeniedTitle
    : data.copy.deviceTitle;
</script>

<svelte:head>
  {#if data.state !== "error"}
    <title>{title} - Life@USTC</title>
  {/if}
</svelte:head>

{#if data.state === "error"}
  <DeviceErrorPanel
    copy={data.copy}
    reason={data.reason}
    title={data.title ?? data.copy.deviceTitle}
  />
{:else}
  <section class="mx-auto grid min-h-[calc(100dvh-14rem)] w-full max-w-lg content-center py-6 sm:py-10">
    <Card.Root class="gap-0 py-0">
      <Card.Header class="p-4 sm:p-6">
        <PageHeader title={title} titleClass="text-2xl" description={data.state === "form" ? data.copy.deviceCodeHint : undefined} />
      </Card.Header>
      <Card.Content class="grid min-w-0 gap-4 border-t p-4 sm:p-6">
        {#if data.state === "result"}
          <DeviceResultPanel copy={data.copy} result={deviceResult} />
        {:else if approvalRequest}
          <DeviceApprovalPanel
            approvalRequest={approvalRequest}
            copy={data.copy}
            deviceDecisionAction={deviceDecisionAction}
            pendingDecision={pendingDecision}
          />
        {:else}
          <DeviceCodeForm code={data.code ?? ""} copy={data.copy} />
        {/if}
      </Card.Content>
    </Card.Root>
  </section>
{/if}
