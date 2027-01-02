<script lang="ts">
import Pencil from "@lucide/svelte/icons/pencil";
import Trash2 from "@lucide/svelte/icons/trash-2";
import { AlertDialogClose } from "@ui-sdk/svelte/alert-dialog";
import LazyMarkdownPreview from "#lib/components/LazyMarkdownPreview.svelte";
import TaskCompletionButton from "#lib/components/TaskCompletionButton.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button, buttonVariants } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import { cn } from "#lib/utils.js";
import type {
  WorkspaceTodoItem,
  WorkspaceTodosCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { todoPriorityVariant } from "../lib/todos/display";
import type { TodoDisplay } from "../lib/todos/tab-display";
import TodoOriginLink from "./TodoOriginLink.svelte";

let {
  closeLabel,
  saveFailed,
  display,
  deleteTodo,
  onClose,
  openTodoEditor,
  todo,
  savingIds,
  todosCopy,
  toggleTodoCompletion,
}: {
  closeLabel: string;
  saveFailed: boolean;
  display: TodoDisplay;
  deleteTodo: (todo: WorkspaceTodoItem) => Promise<void>;
  onClose: () => void;
  openTodoEditor: (todo: WorkspaceTodoItem) => void;
  todo: WorkspaceTodoItem | null;
  savingIds: ReadonlySet<string>;
  todosCopy: WorkspaceTodosCopy;
  toggleTodoCompletion: (todo: WorkspaceTodoItem) => void;
} = $props();

function deleteDescription(todo: WorkspaceTodoItem) {
  return todosCopy.deleteConfirmDescription.replace(
    "{title}",
    () => todo.title,
  );
}
</script>

{#if todo}
  {@const selected = todo}
  <Dialog.Root open={true} onOpenChange={(open) => { if (!open) onClose(); }}>
    <Dialog.Content
      {closeLabel}
      initialFocus="content"
      class="min-w-0 grid-rows-[auto_minmax(4rem,1fr)_auto] gap-0 p-0 sm:max-h-[min(calc(100dvh-2rem),40rem)] sm:max-w-lg"
    >
      <Dialog.Header class="min-w-0 px-5 pt-4 pb-3">
        <Dialog.Title class={cn("pr-3 leading-tight font-semibold wrap-anywhere [@media(max-height:30rem)]:text-sm", todo.completed && "line-through")}>
          {todo.title}
        </Dialog.Title>
        <TodoOriginLink origin={todo.origin} labels={todosCopy.origin} />
        <Dialog.Description class="sr-only">
          {todosCopy.priority[todo.priority]} · {display.fmtDate(todo.dueAt)}
        </Dialog.Description>
      </Dialog.Header>
      <ScrollArea class="min-h-0 min-w-0">
        <div class="grid min-w-0 gap-4 px-5 pt-2 pb-5">
          <div class="min-w-0">
            <p class="text-muted-foreground text-sm">{todosCopy.dueAtLabel}</p>
            <p class="mt-1 text-xl font-semibold tracking-tight">
              {display.fmtDate(todo.dueAt)}
            </p>
            {#if todo.dueAt && !todo.completed}
              <p
                class={cn(
                  "mt-1 text-sm",
                  display.isDueOverdue(todo.dueAt)
                    ? "text-destructive font-medium"
                    : "text-muted-foreground",
                )}
              >
                {display.relativeDueLabel(todo.dueAt)}
              </p>
            {/if}
            <Table class="mt-4">
              <tbody>
                <tr>
                  <th
                    class="text-muted-foreground h-auto w-[38%] px-0 py-2"
                    scope="row"
                  >
                    {todosCopy.priorityLabel}
                  </th>
                  <td class="h-auto px-0 py-2">
                    <Badge
                      variant={todoPriorityVariant[todo.priority]}
                    >
                      {todosCopy.priority[todo.priority]}
                    </Badge>
                  </td>
                </tr>
                <tr>
                  <th
                    class="text-muted-foreground h-auto px-0 py-2"
                    scope="row"
                  >
                    {todosCopy.statusLabel}
                  </th>
                  <td class="h-auto px-0 py-2">
                    {display.todoStatus(todo)}
                  </td>
                </tr>
              </tbody>
            </Table>
          </div>
          {#if todo.content}
            <LazyMarkdownPreview class="min-w-0 text-sm [--paragraph-indent:0]" content={todo.content} />
          {:else}
            <p class="text-muted-foreground text-sm">{todosCopy.contentEmpty}</p>
          {/if}
        </div>
      </ScrollArea>
      <div data-slot="dialog-footer" class="mx-0 mb-0 grid p-3 sm:grid-cols-1 sm:px-5">
        {#if saveFailed}
          <Alert.Message variant="destructive">{todosCopy.saveFailed}</Alert.Message>
        {/if}
        <div class="flex w-full items-center gap-2 sm:gap-3">
          <AlertDialog.Root pendingAnnouncement={todosCopy.deleting}>
            <AlertDialog.Trigger
              aria-label={todosCopy.deleteAriaLabel}
              class={cn(buttonVariants({ variant: "destructive" }), "max-sm:size-11 max-sm:shrink-0 max-sm:p-0")}
              disabled={savingIds.has(todo.id)}
              type="button"
            >
              <Trash2 data-icon="inline-start" />
              <span class="max-sm:sr-only">{todosCopy.delete}</span>
            </AlertDialog.Trigger>
            <AlertDialog.Content class="max-w-md sm:max-w-md">
              <AlertDialog.Heading
                title={todosCopy.deleteConfirmTitle}
                description={deleteDescription(todo)}
                descriptionClass="[overflow-wrap:anywhere]"
              />
              <AlertDialogClose value="confirm" action={() => deleteTodo(selected)}>
                {#snippet render({ props, state })}
                  {#if state.error}
                    <Alert.Message variant="destructive">{todosCopy.deleteFailed}</Alert.Message>
                  {/if}
                  <div data-slot="alert-dialog-footer">
                    <AlertDialog.Cancel>{todosCopy.cancel}</AlertDialog.Cancel>
                    <Button {...props} variant="destructive">
                      {#if state.pending}
                        <Spinner aria-hidden="true" data-icon="inline-start" />
                        {todosCopy.deleting}
                      {:else}
                        {state.error ? todosCopy.retryDelete : todosCopy.delete}
                      {/if}
                    </Button>
                  </div>
                {/snippet}
              </AlertDialogClose>
            </AlertDialog.Content>
          </AlertDialog.Root>
          <TaskCompletionButton
            class="min-w-0 whitespace-normal max-sm:flex-1 max-sm:px-1 sm:max-md:px-3"
            completed={todo.completed}
            saving={savingIds.has(todo.id)}
            savingLabel={todosCopy.saving}
            label={display.todoActionLabel(todo)}
            onclick={() => void toggleTodoCompletion(todo)}
          />
          <Button
            icon={Pencil}
            class="ml-auto max-sm:size-11 max-sm:shrink-0 max-sm:p-0"
            disabled={savingIds.has(todo.id)}
            variant="outline"
            onclick={() => openTodoEditor(todo)}
          >
            <span class="max-sm:sr-only">{todosCopy.editTitle}</span>
          </Button>
        </div>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}
