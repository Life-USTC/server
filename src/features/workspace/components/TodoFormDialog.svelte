<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import DateTimePicker from "#lib/components/DateTimePicker.svelte";
import EditorDialog from "#lib/components/EditorDialog.svelte";
import MarkdownEditor from "#lib/components/MarkdownEditor.svelte";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import {
  TODO_CONTENT_MAX_LENGTH,
  TODO_TITLE_MAX_LENGTH,
} from "@/features/todos/lib/todo-limits";
import type {
  WorkspaceTabCopy,
  WorkspaceTodoItem,
  WorkspaceTodosCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { toShanghaiDateTimeLocalValue } from "@/lib/time/shanghai-format";
import { editorSubmission } from "../lib/editor-submission.svelte";
import { validateTodoForm } from "../lib/forms";
import { TODO_WRITE_TIMEOUT_MS } from "../lib/todos/api";
import { todoPriorityOptions, todoPriorityOrder } from "../lib/todos/display";

let {
  commentsCopy,
  onClose,
  todo,
  todosCopy,
}: {
  commentsCopy: WorkspaceTabCopy<"todos">["comments"];
  onClose: () => void;
  todo: WorkspaceTodoItem | null;
  todosCopy: WorkspaceTodosCopy;
} = $props();

let priorityValue = $derived(todo?.priority ?? "medium");
const idPrefix = $derived(todo ? "edit-todo" : "create-todo");
const titleId = $derived(`${idPrefix}-title`);
const priorityId = $derived(`${idPrefix}-priority`);
const dueAtLabelId = $derived(`${idPrefix}-due-at-label`);
const contentLabelId = $derived(`${idPrefix}-content-label`);

const { feedback, submit } = editorSubmission((data) => ({
  validationError: validateTodoForm(data, todosCopy),
  successPath: "/workspace/todos",
  timeoutMs: TODO_WRITE_TIMEOUT_MS,
  failed: todosCopy.saveFailed,
  unconfirmed: todosCopy.saveUnconfirmed,
  onSaved() {
    onClose();
    toast.success(todo ? todosCopy.updateSuccess : todosCopy.createSuccess);
  },
}));
const saving = $derived(feedback.saving);
</script>

<EditorDialog
  size="sm"
  title={todo ? todosCopy.editTitle : todosCopy.createTitle}
  submitLabel={todo ? todosCopy.saveChanges : todosCopy.createAction}
  copy={todosCopy}
  {onClose}
  {saving}
  error={feedback.error}
  submission={{ action: todo ? "?/updateTodo" : "?/createTodo", submit }}
>
  {#if todo}<input name="id" type="hidden" value={todo.id} />{/if}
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
  <div class="grid min-w-0 grid-cols-1 gap-4 @md/field-group:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] [@media(max-height:30rem)]:gap-2">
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
  </div>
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
</EditorDialog>
