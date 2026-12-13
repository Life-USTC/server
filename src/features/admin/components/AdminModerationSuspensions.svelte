<script lang="ts">
import Unlock from "@lucide/svelte/icons/unlock";
import type { ConfirmationLabels } from "#lib/browser/confirmation.js";
import ConfirmationDialog from "#lib/components/ConfirmationDialog.svelte";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import TableRowActions from "#lib/components/TableRowActions.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { formatMessage } from "@/shared/lib/format-message";
import type { AdminModerationFilterControls } from "./admin-moderation-page-types";
import ModerationCollection from "./ModerationCollection.svelte";

type ModerationSuspension = {
  expiresAt?: string | Date | null;
  id: string;
  liftedAt?: string | Date | null;
  reason?: string | null;
  user: { id: string; name?: string | null; username?: string | null };
};

type SuspensionsCopy = {
  actions: string;
  active: string;
  cancelButton: string;
  expires: string;
  expiresAt: string;
  liftSuspensionAction: string;
  liftSuspensionConfirmAction: string;
  liftSuspensionConfirmDescription: string;
  liftSuspensionConfirmTitle: string;
  lifted: string;
  noReason: string;
  noSuspensions: string;
  permanent: string;
  reason: string;
  saving: string;
  status: string;
  user: string;
};

export let filterControls: AdminModerationFilterControls;
export let copy: SuspensionsCopy;
export let labels: ConfirmationLabels;
export let formatDate: (value: string | Date) => string;
export let suspensions: ModerationSuspension[];

let pendingLiftSuspension: ModerationSuspension | null = null;

function userLabel(suspension: ModerationSuspension) {
  return suspension.user.name ?? suspension.user.username ?? suspension.user.id;
}

function expiresLabel(suspension: ModerationSuspension) {
  return suspension.expiresAt
    ? formatMessage(copy.expiresAt, {
        date: formatDate(suspension.expiresAt),
      })
    : copy.permanent;
}
</script>

<section class="grid gap-3">
  <ModerationCollection
    tableClass="w-full min-w-[54rem]"
    actionsLabel={copy.actions}
    columns={[
      ["author", 23],
      ["reason", 34],
      ["expiresAt", 20],
      ["status", 13],
    ]}
    {filterControls}
    items={suspensions}
    label={copy.user}
    emptyDescription={copy.noSuspensions}
    fields={["search", "author", "reason", "expiresAt", "status"]}
  >
    {#snippet card(suspension: ModerationSuspension)}
      <Item.Content class="min-w-0 gap-2">
        {@const currentUserLabel = userLabel(suspension)}
        <Item.Title title={currentUserLabel}>{currentUserLabel}</Item.Title>
        {#if suspension.user.username}
        <Item.Description class="font-mono">
          @{suspension.user.username}
        </Item.Description>
        {/if}
      <Item.Description title={`${suspension.reason ?? copy.noReason} · ${expiresLabel(suspension)}`}>
        <TruncatedText text={`${suspension.reason ?? copy.noReason} · ${expiresLabel(suspension)}`} />
      </Item.Description>
      </Item.Content>
      <Item.Actions class="flex-wrap items-center gap-2">
        {#if suspension.liftedAt}
          <Badge variant="ghost">{copy.lifted}</Badge>
        {:else}
          <Badge variant="destructive">{copy.active}</Badge>
          <Button
            icon={Unlock}
            onclick={() => pendingLiftSuspension = suspension}
            size="sm"
            variant="ghost"
          >
            {copy.liftSuspensionAction}
          </Button>
        {/if}
      </Item.Actions>
    {/snippet}
    {#snippet cells(suspension: ModerationSuspension)}
      {@const currentUserLabel = userLabel(suspension)}
      <td class="max-w-0">
        <div class="grid min-w-0 gap-0.5">
          <span class="block max-w-full" title={currentUserLabel}>
            <TruncatedText class="font-medium" text={currentUserLabel} />
          </span>
          <TruncatedText
            class="font-mono text-muted-foreground text-xs"
            text={suspension.user.username ? `@${suspension.user.username}` : null}
          />
        </div>
      </td>
      <td class="max-w-0">
        <TruncatedText
          lines={2}
          text={suspension.reason ?? copy.noReason}
        />
      </td>
      <td class="whitespace-nowrap text-left tabular-nums text-muted-foreground">
        {expiresLabel(suspension)}
      </td>
      <td class="text-left">
        {#if suspension.liftedAt}
          <Badge variant="ghost">{copy.lifted}</Badge>
        {:else}
          <Badge variant="destructive">{copy.active}</Badge>
        {/if}
      </td>
      <td class="w-14 min-w-14 text-left">
        {#if !suspension.liftedAt}
          <TableRowActions>
            <TableIconButton
              label={copy.liftSuspensionAction}
              onclick={() => pendingLiftSuspension = suspension}
            >
              <Unlock />
            </TableIconButton>
          </TableRowActions>
        {/if}
      </td>
    {/snippet}
  </ModerationCollection>
</section>

{#if pendingLiftSuspension}
  <ConfirmationDialog
    {labels}
    title={copy.liftSuspensionConfirmTitle}
    description={formatMessage(copy.liftSuspensionConfirmDescription, { user: userLabel(pendingLiftSuspension) })}
    cancelLabel={copy.cancelButton}
    confirmLabel={copy.liftSuspensionConfirmAction}
    pendingLabel={copy.saving}
    action="?/liftSuspension"
    icon={Unlock}
    close={() => { pendingLiftSuspension = null; }}
  >
    <input type="hidden" name="id" value={pendingLiftSuspension.id} />
  </ConfirmationDialog>
{/if}
