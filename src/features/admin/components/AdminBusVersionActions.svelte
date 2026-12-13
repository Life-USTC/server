<script lang="ts">
import CheckCircle from "@lucide/svelte/icons/check-circle";
import Trash2 from "@lucide/svelte/icons/trash-2";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import TableRowActions from "#lib/components/TableRowActions.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type {
  AdminBusCopy,
  AdminBusVersion,
  AdminBusVersionAction,
} from "./admin-bus-types";

interface Props {
  copy: AdminBusCopy;
  compact?: boolean;
  onAction: AdminBusVersionAction;
  pendingAction: string | null;
  version: AdminBusVersion;
}

let {
  copy,
  compact = false,
  onAction,
  pendingAction,
  version,
}: Props = $props();
</script>

{#if !version.isEnabled}
  {#if compact}
    <div class="flex flex-wrap justify-end gap-2">
      <Button
        disabled={Boolean(pendingAction)}
        onclick={() => onAction(version, "activate")}
        size="sm"
        variant="outline"
      >
        <CheckCircle data-icon="inline-start" />
        {copy.activateAction}
      </Button>
      <Button
        icon={Trash2}
        disabled={Boolean(pendingAction)}
        onclick={() => onAction(version, "delete")}
        size="sm"
        variant="destructive"
      >
        {copy.deleteAction}
      </Button>
    </div>
  {:else}
    <TableRowActions>
      <TableIconButton
        disabled={Boolean(pendingAction)}
        label={copy.activateAction}
        onclick={() => onAction(version, "activate")}
      >
        <CheckCircle />
      </TableIconButton>
      <TableIconButton
        disabled={Boolean(pendingAction)}
        label={copy.deleteAction}
        variant="destructive"
        onclick={() => onAction(version, "delete")}
      >
        <Trash2 />
      </TableIconButton>
    </TableRowActions>
  {/if}
{/if}
