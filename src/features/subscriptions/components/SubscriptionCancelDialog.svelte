<script lang="ts">
import * as Alert from "#lib/components/ui/alert/index.js";
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import { formatMessage } from "@/shared/lib/format-message";

let {
  open = $bindable(false),
  name,
  copy,
  onconfirm,
  onOpenChange,
}: {
  open?: boolean;
  name: string;
  copy: {
    unsubscribeTitle: string;
    unsubscribeDescription: string;
    cancelUnsubscribe: string;
    confirmUnsubscribe: string;
    optOutError: string;
  };
  onconfirm: () => boolean | Promise<boolean>;
  onOpenChange?: (value: boolean) => void;
} = $props();
let pending = $state(false);
let failed = $state(false);
function change(value: boolean) {
  if (pending) return;
  open = value;
  if (!value) failed = false;
  onOpenChange?.(value);
}
async function confirm(event: MouseEvent) {
  event.preventDefault();
  if (pending) return;
  pending = true;
  failed = false;
  try {
    if (await onconfirm()) {
      pending = false;
      change(false);
    } else failed = true;
  } catch {
    failed = true;
  } finally {
    pending = false;
  }
}
</script>
<AlertDialog.Root dismissible={!pending} {open} onOpenChange={change}>
  <AlertDialog.Content>
    <AlertDialog.Heading
      title={copy.unsubscribeTitle}
      description={formatMessage(copy.unsubscribeDescription, { name })}
    />
    {#if failed}<Alert.Message variant="destructive">{copy.optOutError}</Alert.Message>{/if}
    <div data-slot="alert-dialog-footer">
      <AlertDialog.Cancel disabled={pending}>{copy.cancelUnsubscribe}</AlertDialog.Cancel>
      <AlertDialog.Action variant="destructive" disabled={pending} onclick={confirm}>
        {#if pending}<Spinner data-icon="inline-start" aria-hidden="true" />{/if}
        {copy.confirmUnsubscribe}
      </AlertDialog.Action>
    </div>
  </AlertDialog.Content>
</AlertDialog.Root>
