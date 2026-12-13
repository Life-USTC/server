<script lang="ts">
import CheckCircleIcon from "@lucide/svelte/icons/check-circle";
import { toast } from "@ui-sdk/svelte/toast";
import { untrack } from "svelte";
import {
  type ConfirmationLabels,
  type ConfirmationResult,
  reloadPage,
  runConfirmation,
} from "#lib/browser/confirmation.js";
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import { adminUserDisplayName } from "../lib/admin-users-display";
import {
  changeAdminUser,
  profileChanges,
  type UserChange,
} from "../lib/admin-users-page-actions";
import { suspensionExpiresAt } from "../lib/suspension-expiration";
import AdminUserDialogHeader from "./AdminUserDialogHeader.svelte";
import AdminUserProfileSection from "./AdminUserProfileSection.svelte";
import AdminUserSuspensionSection from "./AdminUserSuspensionSection.svelte";
import type {
  AdminUserFormatter,
  AdminUserRow,
  AdminUsersCopy,
  AdminUsersModerationCopy,
} from "./admin-user-types";

let {
  close,
  copy,
  labels,
  moderationCopy,
  replaceUser,
  selectedUser,
  suspendDurationOptions,
  suspensionLabel,
}: {
  close: () => void;
  copy: AdminUsersCopy;
  labels: ConfirmationLabels;
  moderationCopy: AdminUsersModerationCopy;
  replaceUser: (updated: AdminUserRow) => void;
  selectedUser: AdminUserRow;
  suspendDurationOptions: Array<{ label: string; value: string }>;
  suspensionLabel: AdminUserFormatter;
} = $props();

// A suspension update must not reset unsaved profile edits.
const initial = untrack(() => selectedUser);
let editName = $state(initial.name ?? "");
let editUsername = $state(initial.username ?? "");
let editIsAdmin = $state(initial.isAdmin);
let suspendDuration = $state("3d");
let suspendExpiresAt = $state("");
let suspendReason = $state("");

type Action = UserChange["kind"];
let confirmation = $state<"update" | "suspend" | null>(null);
let pending = $state<Action | null>(null);
let outcome = $state<ConfirmationResult>("confirmed");
const busy = $derived(pending !== null);
const disabled = $derived(busy || outcome === "unconfirmed");
const fields = $derived(
  profileChanges(initial, editName, editUsername, editIsAdmin),
);
const changed = $derived(Object.keys(fields).length > 0);

async function submit(
  action: Action,
  signal: AbortSignal,
): Promise<ConfirmationResult> {
  const change: UserChange =
    action === "update"
      ? { kind: action, fields }
      : action === "suspend"
        ? {
            kind: action,
            reason: suspendReason,
            expiresAt: suspensionExpiresAt(suspendDuration, suspendExpiresAt),
          }
        : { kind: action };

  const result = await changeAdminUser(selectedUser, change, copy, signal);
  if (result === "unconfirmed" || "error" in result) return result;

  replaceUser(result.user);
  toast.success(
    action === "update"
      ? copy.updateSuccess
      : action === "suspend"
        ? copy.suspendSuccess
        : copy.liftSuccess,
  );
  if (action === "update") close();
  return "confirmed";
}

async function request(action: Action) {
  if (disabled || confirmation) return;
  outcome = "confirmed";
  if (
    (action === "update" && fields.isAdmin !== undefined) ||
    (action === "suspend" && selectedUser.activeSuspension)
  ) {
    confirmation = action;
    return;
  }
  pending = action;
  outcome = await runConfirmation((signal) => submit(action, signal));
  pending = null;
}
</script>

<Dialog.Root open={true} dismissible={!busy && !confirmation} onOpenChange={(open) => { if (!open && !busy && !confirmation) close(); }}>
  <Dialog.Content
    class="h-[min(46rem,calc(100dvh-1rem))] max-h-[calc(100dvh-1rem)] max-w-2xl grid-rows-[auto_minmax(6rem,1fr)_auto] gap-3 sm:max-w-2xl"
    showCloseButton={!busy}
    closeLabel={labels.close}
    aria-labelledby="admin-user-dialog-title"
    aria-busy={busy}
  >
    <AdminUserDialogHeader {copy} user={selectedUser} />
    <ScrollArea class="min-h-0 min-w-0 overflow-hidden">
      <div class="grid min-w-0 gap-5 px-1 py-2 sm:px-5 sm:py-4">
        <AdminUserProfileSection {copy} {disabled} bind:editIsAdmin bind:editName bind:editUsername />
        <AdminUserSuspensionSection
          {copy} {disabled} {pending} {moderationCopy}
          onAction={request}
          {selectedUser}
          bind:suspendDuration
          {suspendDurationOptions}
          bind:suspendExpiresAt
          bind:suspendReason
          {suspensionLabel}
        />
      </div>
    </ScrollArea>
    <div class="grid gap-3">
      {#if outcome !== "confirmed"}
        <Alert.Message variant="destructive">{outcome === "unconfirmed" ? labels.unconfirmed : outcome.error}</Alert.Message>
      {/if}
      <Dialog.Actions cancelLabel={outcome === "unconfirmed" ? labels.close : moderationCopy.cancelButton} onCancel={close} cancelDisabled={busy}>
        {#if outcome === "unconfirmed"}
          <Button onclick={reloadPage}>{labels.reload}</Button>
        {:else}
          <Button loading={pending === "update"} icon={CheckCircleIcon} disabled={disabled || !changed} onclick={() => request("update")}>
            <span>{pending === "update" ? copy.saving : copy.saveAction}</span>
          </Button>
        {/if}
      </Dialog.Actions>
    </div>
  </Dialog.Content>
</Dialog.Root>

{#if confirmation}
  {@const intent = confirmation}
  {@const role = intent === "update"}
  <ConfirmationDialog
    {labels}
    title={role ? copy.roleChangeConfirmTitle : copy.updateSuspensionConfirmTitle}
    description={role
      ? (editIsAdmin ? copy.grantAdminConfirmDescription : copy.revokeAdminConfirmDescription)
      : copy.updateSuspensionConfirmDescription}
    cancelLabel={moderationCopy.cancelButton}
    confirmLabel={role ? copy.confirmRoleChange : copy.updateSuspensionAction}
    pendingLabel={role ? copy.saving : copy.suspending}
    destructive={!role}
    action={(signal) => submit(intent, signal)}
    close={() => { confirmation = null; }}
  >
    <p class="text-sm font-medium wrap-anywhere">{adminUserDisplayName(selectedUser)}</p>
  </ConfirmationDialog>
{/if}
