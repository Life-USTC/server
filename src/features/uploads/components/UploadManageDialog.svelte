<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, untrack } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { hasAsciiControlCharacters } from "@/lib/text/ascii-control-characters";
import { formatMessage } from "@/shared/lib/format-message";
import { invalidate } from "$app/navigation";
import { page } from "$app/state";
import {
  changeUpload,
  type UploadOutcome,
  uploadListUrl,
} from "../lib/upload-actions";
import type { getUploadPageCopy } from "../server/upload-page-copy";

let {
  upload,
  action,
  copy,
  close,
}: {
  upload: { id: string; filename: string; size: number };
  action: "rename" | "delete";
  copy: ReturnType<typeof getUploadPageCopy>["uploads"];
  close: () => void;
} = $props();

let filename = $state(untrack(() => upload.filename));
let pending = $state(false);
let outcome = $state<UploadOutcome>();
const rename = $derived(action === "rename");
const name = $derived(rename ? filename.trim() : upload.filename);
const refreshOnly = $derived(outcome === "saved" || outcome === "unconfirmed");
const error = $derived.by(() => {
  if (outcome === "rejected")
    return rename
      ? copy.toastRenameErrorDescription
      : copy.toastDeleteErrorDescription;
  if (outcome === "unconfirmed") return copy.unconfirmed;
  if (outcome === "saved" && !pending) return copy.refreshFailed;
  return "";
});
const invalidName = $derived(rename && hasAsciiControlCharacters(filename));
const cannotSubmit = $derived(
  pending ||
    (rename &&
      !refreshOnly &&
      (invalidName || !name || name === upload.filename)),
);
const lifetime = new AbortController();
onDestroy(() => lifetime.abort());

function openChanged(open: boolean) {
  if (!open && !pending) close();
}

async function refreshList(signal: AbortSignal) {
  if (!navigator.onLine || signal.aborted) return false;
  const timeout = new Promise<false>((resolve) => {
    signal.addEventListener("abort", () => resolve(false), { once: true });
  });
  const refreshed = invalidate(uploadListUrl, true).then(
    () => !page.error,
    () => false,
  );
  return Promise.race([refreshed, timeout]);
}

async function submit(event: Event) {
  event.preventDefault();
  if (cannotSubmit) return;
  pending = true;
  const signal = AbortSignal.any([
    lifetime.signal,
    AbortSignal.timeout(15_000),
  ]);
  try {
    if (!refreshOnly) {
      outcome = undefined;
      outcome = await changeUpload(
        upload,
        action === "rename" ? { action, filename: name } : { action },
        signal,
      ).catch(() => "unconfirmed" as const);
      if (lifetime.signal.aborted || outcome !== "saved") return;
    }
    // Once the write may have reached the server, retry only the read.
    const refreshed = await refreshList(signal);
    if (lifetime.signal.aborted) {
      if (page.error) toast.error(error || copy.refreshFailed);
      return;
    }
    if (!refreshed) return;
    if (outcome === "saved") {
      toast.success(
        formatMessage(
          rename ? copy.toastRenameSuccessTitle : copy.toastDeleteSuccessTitle,
          { name },
        ),
      );
    }
    close();
  } finally {
    pending = false;
  }
}
</script>

{#if rename}
  <Dialog.Root open={true} dismissible={!pending} onOpenChange={openChanged}>
    <Dialog.Content showCloseButton={false}>
      <Dialog.Header heading={copy.renameAction}>
        <Dialog.Description class="[overflow-wrap:anywhere]">{upload.filename}</Dialog.Description>
      </Dialog.Header>
      <form onsubmit={submit} class="grid gap-4" aria-busy={pending}>
        <Field.FieldGroup>
          <Field.Field>
            <Field.FieldLabel for="upload-filename">{copy.tableName}</Field.FieldLabel>
            <Input
              id="upload-filename"
              bind:value={filename}
              required
              maxlength={255}
              disabled={pending || refreshOnly}
              aria-invalid={invalidName || undefined}
              aria-describedby={invalidName ? "upload-filename-error" : undefined}
            />
            {#if invalidName}
              <Field.Error id="upload-filename-error">{copy.invalidFilename}</Field.Error>
            {/if}
          </Field.Field>
        </Field.FieldGroup>
        {#if error && !invalidName}<Alert.Message variant="destructive">{error}</Alert.Message>{/if}
        <Dialog.Actions cancelLabel={copy.cancelRenameAction} onCancel={close} cancelDisabled={pending}>
          <Button loading={pending} type="submit" disabled={cannotSubmit}>
            {#if pending}{refreshOnly ? copy.refreshing : copy.saving}
            {:else}{refreshOnly ? copy.refreshAction : copy.saveRenameAction}{/if}
          </Button>
        </Dialog.Actions>
      </form>
    </Dialog.Content>
  </Dialog.Root>
{:else}
  <AlertDialog.Root open={true} dismissible={!pending} onOpenChange={openChanged}>
    <AlertDialog.Confirmation
      compact
      title={copy.deleteAction}
      description={formatMessage(copy.deleteConfirm, { name: upload.filename })}
      descriptionClass="[overflow-wrap:anywhere]"
      {error}
      cancelLabel={copy.cancelRenameAction}
      confirmLabel={refreshOnly ? copy.refreshAction : copy.deleteAction}
      pendingLabel={refreshOnly ? copy.refreshing : copy.deleting}
      destructive={!refreshOnly}
      {pending}
      onclick={submit}
    />
  </AlertDialog.Root>
{/if}
