<script lang="ts">
import { onDestroy, untrack } from "svelte";
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
import { HOMEWORK_WRITE_TIMEOUT_MS } from "@/features/homeworks/lib/homework-limits";
import { formatMessage } from "@/shared/lib/format-message";
import { deleteSectionHomework } from "../lib/homeworks";
import type {
  SectionDetailCopy,
  SectionHomework,
} from "../lib/section-detail-controller-types";

let {
  homework,
  copy,
  editorCopy,
  viewerId,
  onCancel,
  onDeleted,
}: {
  homework: SectionHomework;
  copy: SectionDetailCopy["homeworks"];
  editorCopy: SectionDetailCopy["editor"];
  viewerId: string;
  onCancel: () => void;
  onDeleted: () => void;
} = $props();

const ownerId = untrack(() => viewerId);
const lifetime = new AbortController();
onDestroy(() => lifetime.abort());
let pending = $state(false);
let error = $state("");

async function confirmDelete() {
  if (pending) return;
  pending = true;
  error = "";
  try {
    const result = await deleteSectionHomework(
      homework.id,
      ownerId,
      AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(HOMEWORK_WRITE_TIMEOUT_MS),
      ]),
    );
    if (lifetime.signal.aborted) return;
    if (result) {
      if (result === "unauthorized") error = editorCopy.draftSignedOut;
      else if (result === "account-changed")
        error = editorCopy.draftAccountChanged;
      else if (result === "rejected") error = copy.deleteFailed;
      else error = copy.deleteUnconfirmed;
      return;
    }
  } catch {
    if (!lifetime.signal.aborted) error = copy.deleteUnconfirmed;
    return;
  } finally {
    pending = false;
  }
  onDeleted();
}
</script>

<AlertDialog.Root
  open
  dismissible={!pending}
  onOpenChange={(open) => {
    if (!open && !pending) onCancel();
  }}
>
  <AlertDialog.Confirmation
    title={copy.deleteTitle}
    description={formatMessage(copy.deleteDescription, { title: homework.title })}
    cancelLabel={copy.cancel}
    confirmLabel={copy.deleteAction}
    pendingLabel={copy.deleting}
    {pending}
    {error}
    secondaryCancel
    onclick={confirmDelete}
  />
</AlertDialog.Root>
