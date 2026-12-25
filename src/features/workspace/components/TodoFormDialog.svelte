<script lang="ts">
import { untrack } from "svelte";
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
import { DEFAULT_TODO_PRIORITY } from "@/features/todos/lib/todo-priority";
import type {
  WorkspaceTabCopy,
  WorkspaceTodoItem,
  WorkspaceTodosCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { toShanghaiDateTimeLocalValue } from "@/lib/time/shanghai-format";
import { editorSubmission } from "../lib/editor-submission.svelte";
import { TODO_WRITE_TIMEOUT_MS } from "../lib/todos/api";
import { todoPriorityOptions, todoPriorityOrder } from "../lib/todos/display";
import { parseTodoForm } from "../lib/todos/form";

let {
  source,
  duplicate,
  viewerId,
  commentsCopy,
  onClose,
  todo,
  todosCopy,
}: {
  source?: App.PageState["todoSource"];
  duplicate?: boolean;
  viewerId: string;
  commentsCopy: WorkspaceTabCopy<"todos">["comments"];
  onClose: () => void;
  todo: WorkspaceTodoItem | null;
  todosCopy: WorkspaceTodosCopy;
} = $props();

const ownerId = untrack(() => viewerId);
const fields = ["title", "content", "priority", "dueAt"] as const;
// Match browser newline handling and the minute precision shown by the picker.
const original = untrack(() => ({
  title: (todo?.title ?? source?.title ?? "").replace(/[\r\n]/g, ""),
  content: (todo?.content ?? (source ? "<" + source.href + ">" : "")).replace(
    /\r\n?/g,
    "\n",
  ),
  priority: todo?.priority ?? DEFAULT_TODO_PRIORITY,
  dueAt:
    source?.times.length === 1
      ? source.times[0]
      : toShanghaiDateTimeLocalValue(todo?.dueAt),
}));
const draft = $state({ ...original });
const unchanged = $derived(
  todo
    ? fields.filter((key) => draft[key].trim() === original[key].trim())
    : [],
);

const idPrefix = $derived(todo ? "edit-todo" : "create-todo");
const titleId = $derived(`${idPrefix}-title`);
const priorityId = $derived(`${idPrefix}-priority`);
const dueAtLabelId = $derived(`${idPrefix}-due-at-label`);
const contentLabelId = $derived(`${idPrefix}-content-label`);

const { feedback, submit } = editorSubmission((data) => {
  for (const field of unchanged) data.delete(field);
  return {
    validationError:
      parseTodoForm(data, todosCopy, todo ? "update" : "create").error ?? "",
    successPath: "/workspace/todos",
    timeoutMs: TODO_WRITE_TIMEOUT_MS,
    failed: todosCopy.saveFailed,
    unconfirmed: todosCopy.saveUnconfirmed,
    success: todo ? todosCopy.updateSuccess : todosCopy.createSuccess,
    refreshFailed: todosCopy.refreshFailed,
    onClose,
  };
});
const saving = $derived(feedback.saving);
</script>

<EditorDialog
  size="sm"
  title={todo ? todosCopy.editTitle : todosCopy.createTitle}
  submitLabel={todo ? todosCopy.saveChanges : todosCopy.createAction}
  copy={todosCopy}
  {onClose}
  {saving}
  submitDisabled={unchanged.length === fields.length}
  error={feedback.error}
  submission={{ action: todo ? "?/updateTodo" : "?/createTodo", submit }}
>
  {#if source}
    <p class="text-sm text-muted-foreground">{todosCopy.verifySource}</p>
    {#if duplicate}<p class="text-sm font-semibold" role="alert">{todosCopy.duplicateSource}</p>{/if}
    {#if source.times.length>1}
      <fieldset disabled={saving} class="flex min-w-0 flex-wrap gap-2 text-sm">
        <legend>{todosCopy.sourceTimes}</legend>
        {#each source.times as time (time)}
          <button type="button" class="rounded border p-2" aria-pressed={draft.dueAt===time} onclick={()=>{draft.dueAt=time}}>{time.replace("T"," ")}</button>
        {/each}
      </fieldset>
    {/if}
  {/if}
  <input name="expectedUserId" type="hidden" value={ownerId} />
  {#if todo}<input name="id" type="hidden" value={todo.id} />{/if}
  <Field.Field data-disabled={saving ? "true" : undefined} for={titleId} label={todosCopy.titleLabel}>
    <Input
      id={titleId}
      disabled={saving}
      maxlength={TODO_TITLE_MAX_LENGTH}
      name="title"
      placeholder={todosCopy.titlePlaceholder}
      required
      bind:value={draft.title}
    />
  </Field.Field>
  <div class="grid min-w-0 grid-cols-1 gap-4 @md/field-group:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] [@media(max-height:30rem)]:gap-2">
    <Field.Field data-disabled={saving ? "true" : undefined} for={priorityId} label={todosCopy.priorityLabel}>
      <NativeSelect.Root
        bind:value={draft.priority}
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
        bind:value={draft.dueAt}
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
      bind:value={draft.content}
    />
  </Field.Field>
</EditorDialog>
