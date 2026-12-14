<script lang="ts">
import { tick } from "svelte";
import MarkdownEditor from "#lib/components/MarkdownEditor.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import { campusReferenceMarkdownPlugins } from "@/features/markdown/lib/campus-reference-markdown";
import type {
  CommentDraft,
  CommentEditorMode,
} from "../lib/comment-panel-default-state";
import { buildCommentVisibilityOptions } from "../lib/comment-panel-defaults";
import type { getCommentsCopy } from "../lib/comments-copy";
import CommentAttachmentPills from "./CommentAttachmentPills.svelte";
import CommentAudienceFields from "./CommentAudienceFields.svelte";
import CommentUploadButton from "./CommentUploadButton.svelte";
import type { CommentSelectOption } from "./comment-component-types";

let {
  mode,
  triggerId,
  draft = $bindable(),
  labels,
  disabled,
  saving,
  targetKey = $bindable(""),
  targetOptions = [],
  cancel,
  submit,
  upload,
}: {
  mode: CommentEditorMode;
  triggerId: string;
  draft: CommentDraft;
  labels: ReturnType<typeof getCommentsCopy>;
  disabled: boolean;
  saving: boolean;
  targetKey?: string;
  targetOptions?: CommentSelectOption[];
  cancel: () => void;
  submit: () => Promise<void> | void;
  upload: (file: File, draft: CommentDraft) => void;
} = $props();

const uid = $props.id();
const copy = $derived(labels.comments);
const fieldLabel = $derived(
  mode === "new"
    ? copy.markdownCommentLabel
    : mode === "edit"
      ? copy.markdownEditLabel
      : copy.markdownReplyLabel,
);
const action = $derived(
  mode === "new"
    ? copy.postAction
    : mode === "edit"
      ? copy.saveAction
      : copy.postReply,
);
let dragging = $state(false);

async function send(event: KeyboardEvent | MouseEvent) {
  if (disabled || draft.uploading || !draft.body.trim()) return;
  const source = event.currentTarget;
  await submit();
  await tick();
  if (
    source instanceof HTMLElement &&
    !source.isConnected &&
    document.activeElement === document.body
  ) {
    document.getElementById(triggerId)?.focus({ preventScroll: true });
  }
  if (
    draft.error &&
    source instanceof HTMLElement &&
    source.isConnected &&
    document.activeElement === document.body
  )
    source.focus({ preventScroll: true });
}

async function close() {
  if (draft.uploading) {
    draft.uploading.controller.abort();
    return;
  }
  cancel();
  await tick();
  document.getElementById(triggerId)?.focus();
}

function revealActions(element: HTMLElement) {
  element.scrollIntoView({ block: "center" });
}

function drop(event: DragEvent) {
  event.preventDefault();
  dragging = false;
  const file = event.dataTransfer?.files[0];
  if (file && !disabled) upload(file, draft);
}
</script>

<div class="@container relative grid min-w-0 grid-cols-1 gap-3">
  {#if targetOptions.length > 1}
    <Field.Field class="min-w-0 max-w-sm">
      <Field.Label for={`${uid}-target`}>{copy.commentTargetPlaceholder}</Field.Label>
      <NativeSelect.Root
        bind:value={targetKey}
        id={`${uid}-target`}
        options={targetOptions}
        {disabled}
        class="w-full"
      />
      <Field.Description>
        {copy.commentTargetCurrent.replace(
          "{label}",
          targetOptions.find((item) => item.value === targetKey)?.label ?? "",
        )}
      </Field.Description>
    </Field.Field>
  {/if}
  <div class="flex min-w-0 flex-wrap items-center gap-3">
    <CommentAudienceFields
      anonymousId={`${uid}-anonymous`}
      visibilityId={`${uid}-visibility`}
      commentCopy={copy}
      bind:isAnonymous={draft.isAnonymous}
      bind:visibility={draft.visibility}
      visibilityOptions={buildCommentVisibilityOptions(copy)}
      {disabled}
    />
  </div>
  <MarkdownEditor
    {@attach (field: HTMLTextAreaElement) => field.focus()}
    bind:value={draft.body}
    aria-label={fieldLabel}
    modeLabel={copy.markdownModeLabel}
    {copy}
    {disabled}
    isDragActive={dragging}
    placeholder={mode === "reply" ? copy.replyPlaceholder : copy.editorPlaceholder}
    remarkPlugins={campusReferenceMarkdownPlugins}
    rows={mode === "new" ? 6 : mode === "edit" ? 4 : 3}
    ondragleave={() => (dragging = false)}
    ondragover={(event) => {
      event.preventDefault();
      dragging = !disabled;
    }}
    ondrop={drop}
    onkeydown={(event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        void send(event);
      }
    }}
  />
  <CommentAttachmentPills
    {disabled}
    files={draft.files}
    removeLabel={copy.removeAttachment}
    onRemove={(id) => (draft.files = draft.files.filter((file) => file.id !== id))}
  />
  <div
    class="grid min-w-0 grid-cols-1 gap-2 max-md:scroll-mb-16"
    {@attach draft.error ? revealActions : undefined}
  >
    {#if draft.error}
      <Alert.Message variant="destructive" class="wrap-anywhere">{draft.error}</Alert.Message>
    {/if}
    <div class="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
      <CommentUploadButton
        disabled={disabled || Boolean(draft.uploading)}
        uploadLabel={labels.uploads.uploadAction}
        uploading={Boolean(draft.uploading)}
        uploadingLabel={labels.uploads.uploading}
        onFile={(file) => upload(file, draft)}
      />
      <Button
        class="max-w-full whitespace-normal max-md:px-2"
        variant="ghost"
        disabled={disabled && !draft.uploading}
        onclick={close}
      >
        {draft.uploading ? labels.uploads.stopUpload : copy.cancelAction}
      </Button>
      <Button
        class="max-w-full whitespace-normal max-md:grow max-md:px-2"
        disabled={disabled || Boolean(draft.uploading) || !draft.body.trim()}
        onclick={send}
      >
        {saving && mode !== "edit" ? copy.posting : action}
      </Button>
    </div>
  </div>
</div>
