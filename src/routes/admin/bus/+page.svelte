<script lang="ts">
import CheckCircle from "@lucide/svelte/icons/check-circle";
import Download from "@lucide/svelte/icons/download";
import TrashIcon from "@lucide/svelte/icons/trash-2";
import { toast } from "@ui-sdk/svelte/toast";
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import AdminBusCalendarReview from "@/features/admin/components/AdminBusCalendarReview.svelte";
import AdminBusImportDialog from "@/features/admin/components/AdminBusImportDialog.svelte";
import AdminBusVersions from "@/features/admin/components/AdminBusVersions.svelte";
import AdminWorkspace from "@/features/admin/components/AdminWorkspace.svelte";
import type { AdminBusVersion } from "@/features/admin/components/admin-bus-types";
import {
  createPendingEnhancedAction,
  serverOutcomeMessage,
} from "@/features/admin/lib/admin-enhanced-action";
import { formatMessage } from "@/shared/lib/format-message";
import type { ActionData, PageData } from "./$types";

let { data, form }: { data: PageData; form: ActionData } = $props();
let isImportDialogOpen = $state(false);
let pendingAction = $state<string | null>(null);
let selected = $state<{
  version: AdminBusVersion;
  action: "activate" | "delete";
} | null>(null);

let copy = $derived(data.copy.adminBus);

const baseEnhancedAction = createPendingEnhancedAction({
  setPendingAction: (value) => {
    pendingAction = value;
  },
});

function enhancedAction(actionKey: string, onSuccess?: () => void) {
  return baseEnhancedAction(actionKey, (data) => {
    onSuccess?.();
    toast.success(serverOutcomeMessage(data) ?? copy.importSuccess);
  });
}
</script>

<svelte:head><title>{copy.title} - Life@USTC</title></svelte:head>

<AdminWorkspace>
  {#snippet header()}
    <PageHeader title={copy.title} description={copy.subtitle}>
      {#snippet actions()}
        {#if data.review}
          <Button href="/admin/bus" variant="outline">{copy.dismiss}</Button>
        {:else}
          <Button icon={Download} class="w-full sm:w-auto" href="/admin/bus?review=1">
            {copy.reviewAction}
          </Button>
        {/if}
      {/snippet}
    </PageHeader>
  {/snippet}
  {#snippet feedback()}
    {#if form?.message && form.variant === "destructive"}
      <Alert.Message variant={form.variant ?? "default"}>{form.message}</Alert.Message>
    {/if}
  {/snippet}
  {#snippet summary()}
    {#if data.notices.length}
      <section class="grid min-w-0 gap-1 border-b pb-4 text-sm">
        <h2 class="font-semibold">{copy.noticeTitle}</h2>
        <p class="text-muted-foreground">{copy.noticeHint}</p>
        {#each data.notices as item (item.id)}
          <div class="flex flex-wrap items-baseline gap-x-3">
            <time class="text-xs tabular-nums text-muted-foreground">{item.date}</time>
            <a class="min-w-0 wrap-anywhere underline underline-offset-2" href={`/news/${item.id}`} target="_blank" rel="noreferrer">{item.title}</a>
          </div>
        {/each}
      </section>
    {/if}
    {#if data.review}
      {#if data.preview}
        <AdminBusCalendarReview {copy} preview={data.preview} disabled={Boolean(pendingAction)} onConfirm={() => (isImportDialogOpen = true)} />
      {:else}
        <Alert.Message variant="destructive">{copy.reviewFailed}</Alert.Message>
      {/if}
    {/if}
  {/snippet}
  <AdminBusVersions
    common={data.copy.common}
    {copy}
    locale={data.locale}
    onAction={(version, action) => { selected = { version, action }; }}
    {pendingAction}
    versions={data.versions}
  />
</AdminWorkspace>

{#if isImportDialogOpen && data.preview?.state === "new"}
  <AdminBusImportDialog
    checksum={data.preview.checksum}
    active={data.preview.active}
    close={() => (isImportDialogOpen = false)}
    {copy}
    {enhancedAction}
    {pendingAction}
  />
{/if}

{#if selected}
  {@const version = selected.version}
  {@const deleting = selected.action === "delete"}
  <ConfirmationDialog
    labels={data.copy.confirmation}
    titleId={deleting ? "bus-delete-title" : "bus-activate-title"}
    title={deleting ? copy.deleteTitle : copy.activateTitle}
    description={formatMessage(deleting ? copy.deleteDescription : copy.activateDescription, { title: version.title })}
    cancelLabel={copy.cancelAction}
    confirmLabel={deleting ? copy.confirmDeleteAction : copy.confirmActivateAction}
    icon={deleting ? TrashIcon : CheckCircle}
    pendingLabel={deleting ? data.copy.confirmation.deleting : undefined}
    destructive={deleting}
    action={deleting ? "?/deleteVersion" : "?/activateVersion"}
    close={() => { selected = null; }}
  >
    <input type="hidden" name="id" value={version.id} />
    <p class="text-sm text-muted-foreground wrap-anywhere">
      {copy.colKey}: <code>{version.key}</code>
    </p>
  </ConfirmationDialog>
{/if}
