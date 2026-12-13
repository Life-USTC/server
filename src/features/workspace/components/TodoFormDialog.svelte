<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy } from "svelte";
import DateTimePicker from "#lib/components/DateTimePicker.svelte";
import MarkdownEditor from "#lib/components/MarkdownEditor.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import type { CommentsCopy } from "@/features/comments/components/comment-component-types";
import {
  TODO_CONTENT_MAX_LENGTH,
  TODO_TITLE_MAX_LENGTH,
} from "@/features/todos/lib/todo-limits";
import type {
  WorkspaceTodoItem,
  WorkspaceTodosCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { toShanghaiDateTimeLocalValue } from "@/lib/time/shanghai-format";
import { enhance, type SubmitFunction } from "$app/forms";
import { actionResultError, validateTodoForm } from "../lib/forms";
import { TODO_WRITE_TIMEOUT_MS } from "../lib/todos/api";
import { todoPriorityOptions, todoPriorityOrder } from "../lib/todos/display";

let {
  commentsCopy,
  onClose,
  todo,
  todosCopy,
}: {
  commentsCopy: CommentsCopy;
  onClose: () => void;
  todo: WorkspaceTodoItem | null;
  todosCopy: WorkspaceTodosCopy;
} = $props();

let saving = $state(false);
let error = $state("");
let priorityValue = $derived(todo?.priority ?? "medium");
const idPrefix = $derived(todo ? "edit-todo" : "create-todo");
const titleId = $derived(`${idPrefix}-title`);
const priorityId = $derived(`${idPrefix}-priority`);
const dueAtLabelId = $derived(`${idPrefix}-due-at-label`);
const contentLabelId = $derived(`${idPrefix}-content-label`);

let cancelSave: (() => void) | undefined;
onDestroy(() => cancelSave?.());

const submit: SubmitFunction = ({ cancel, controller, formData }) => {
  if (saving) return cancel();
  error = validateTodoForm(formData, todosCopy);
  if (error) return cancel();

  saving = true;
  const timer = setTimeout(() => {
    controller.abort();
    saving = false;
    error = todosCopy.saveUnconfirmed;
  }, TODO_WRITE_TIMEOUT_MS);
  cancelSave = () => {
    clearTimeout(timer);
    controller.abort();
  };
  return async ({ result, update }) => {
    clearTimeout(timer);
    if (controller.signal.aborted) return;
    cancelSave = undefined;
    try {
      if (result.type === "failure") {
        error = actionResultError(result, todosCopy.saveFailed);
        return;
      }
      if (result.type === "error") {
        error = todosCopy.saveFailed;
        return;
      }
      await update({ navigate: false });
      toast.success(todo ? todosCopy.updateSuccess : todosCopy.createSuccess);
      onClose();
    } finally {
      saving = false;
    }
  };
};
</script>

<Dialog.Root
  open
  dismissible={!saving}
  onOpenChange={(open) => {
    if (!open && !saving) onClose();
  }}
>
  <Dialog.Content
    showCloseButton={!saving}
    class="flex h-[calc(100dvh-2rem)] max-h-[calc(100dvh-2rem)] min-h-0 max-w-lg flex-col gap-0 overflow-clip p-0 sm:h-[min(64vh,36rem)] sm:max-h-[min(64vh,36rem)] sm:max-w-lg"
  >
    <form
      class="flex min-h-0 flex-1 flex-col overflow-hidden"
      method="POST"
      action={todo ? "?/updateTodo" : "?/createTodo"}
      use:enhance={submit}
    >
      {#if todo}<input name="id" type="hidden" value={todo.id} />{/if}
      <Dialog.Header class="shrink-0 px-5 pb-2 pt-4"
        heading={todo ? todosCopy.editTitle : todosCopy.createTitle}
        description={todo ? todosCopy.editDescription : todosCopy.subtitle}
      />
      {#if error}
        <div class="shrink-0 px-5 pt-2">
          <Alert.Message variant="destructive">{error}</Alert.Message>
        </div>
      {/if}
      <ScrollArea class="h-0 min-h-0 flex-1">
        <Field.Group class="gap-4 px-5 py-4">
          <Field.Field data-disabled={saving ? "true" : undefined} for={titleId} label={todosCopy.titleLabel}>
            <Input
              id={titleId}
              disabled={saving}
              maxlength={TODO_TITLE_MAX_LENGTH}
              name="title"
              placeholder={todosCopy.titlePlaceholder}
              required
              value={todo?.title ?? ""}
            />
          </Field.Field>
          <Field.Field data-disabled={saving ? "true" : undefined} for={priorityId} label={todosCopy.priorityLabel}>
            <NativeSelect.Root
              bind:value={priorityValue}
              disabled={saving}
              class="w-full"
              id={priorityId}
              name="priority"
              options={todoPriorityOptions(todoPriorityOrder, todosCopy)}
            />
          </Field.Field>
          <Field.Field data-disabled={saving ? "true" : undefined}>
            <Field.Title id={dueAtLabelId}>{todosCopy.dueAtLabel}</Field.Title>
            <DateTimePicker
              aria-labelledby={dueAtLabelId}
              disabled={saving}
              calendarButtonLabel={todosCopy.calendarButtonLabel}
              name="dueAt"
              placeholder={todosCopy.dueAtPlaceholder}
              value={toShanghaiDateTimeLocalValue(todo?.dueAt)}
            />
          </Field.Field>
          <Field.Field data-disabled={saving ? "true" : undefined}>
            <Field.Title id={contentLabelId}>{todosCopy.contentLabel}</Field.Title>
            <MarkdownEditor
              aria-labelledby={contentLabelId}
              disabled={saving}
              copy={commentsCopy}
              maxlength={TODO_CONTENT_MAX_LENGTH}
              modeLabel={commentsCopy.markdownModeLabel}
              name="content"
              placeholder={todosCopy.contentPlaceholder}
              value={todo?.content ?? ""}
            />
          </Field.Field>
        </Field.Group>
      </ScrollArea>
      <Dialog.Actions class="mx-0 mb-0 shrink-0" cancelLabel={todosCopy.cancel} onCancel={onClose} cancelDisabled={saving}>
        <Button loading={saving} disabled={saving} type="submit">
          {saving ? todosCopy.saving : todo ? todosCopy.saveChanges : todosCopy.createAction}
        </Button>
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>
