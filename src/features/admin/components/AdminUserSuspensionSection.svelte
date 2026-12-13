<script lang="ts">
import CheckCircleIcon from "@lucide/svelte/icons/check-circle";
import ShieldAlertIcon from "@lucide/svelte/icons/shield-alert";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import AdminSuspensionFields from "./AdminSuspensionFields.svelte";
import type {
  AdminUserFormatter,
  AdminUserRow,
  AdminUsersCopy,
  AdminUsersModerationCopy,
} from "./admin-user-types";

export let copy: AdminUsersCopy;
export let moderationCopy: AdminUsersModerationCopy;
export let selectedUser: AdminUserRow;
export let suspendDuration: string;
export let suspendDurationOptions: Array<{ label: string; value: string }>;
export let suspendExpiresAt: string;
export let suspendReason: string;
export let suspensionLabel: AdminUserFormatter;

export let pending: "update" | "suspend" | "lift" | null;
export let disabled: boolean;
export let onAction: (action: "suspend" | "lift") => void;
</script>

<Field.Set class="min-w-0 bg-subtle p-3" {disabled}>
  <Field.Legend class="flex flex-wrap items-center gap-2">
    <span>{copy.suspendTitle}</span>
    {#if selectedUser.activeSuspension}
      <Badge variant="destructive">
        {suspensionLabel(selectedUser)}
      </Badge>
    {/if}
  </Field.Legend>
  <Field.Description>{copy.suspendDescription}</Field.Description>
  <AdminSuspensionFields
    copy={{
      durationLabel: moderationCopy.durationLabel,
      expiresLabel: moderationCopy.suspendExpires,
      reasonLabel: moderationCopy.reason,
      calendarButtonLabel: moderationCopy.calendarButtonLabel,
    }}
    idPrefix="admin-user-suspend"
    expiresLabelId="admin-user-suspend-expires-label"
    bind:duration={suspendDuration}
    bind:expiresAt={suspendExpiresAt}
    bind:reason={suspendReason}
    options={suspendDurationOptions}
  />
  <div class="flex flex-wrap gap-3">
    <Button
      loading={pending === "suspend"} icon={ShieldAlertIcon}
      {disabled}
      variant="destructive"
      onclick={() => onAction("suspend")}
    >
      <span>
        {pending === "suspend"
          ? copy.suspending
          : selectedUser.activeSuspension
            ? copy.updateSuspensionAction
            : moderationCopy.suspendAction}
      </span>
    </Button>
    {#if selectedUser.activeSuspension}
      <Button
        loading={pending === "lift"} icon={CheckCircleIcon}
        {disabled}
        variant="outline"
        onclick={() => onAction("lift")}
      >
        <span>
          {pending === "lift" ? copy.lifting : copy.liftSuspensionAction}
        </span>
      </Button>
    {/if}
  </div>
</Field.Set>
