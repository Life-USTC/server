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
import type { TodoDisplay } from "../lib/todos/tab-display";

let {
  display,
  deleteTodo,
  onClose,
  openTodoEditor,
  todo,
  savingIds,
  todosCopy,
  toggleTodoCompletion,
}: {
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
      class="flex h-[calc(100dvh-2rem)] max-h-[calc(100dvh-2rem)] min-h-0 max-w-lg flex-col gap-0 overflow-clip p-0 sm:h-[min(64vh,36rem)] sm:max-h-[min(64vh,36rem)] sm:max-w-lg"
    >
      <Dialog.Header class="shrink-0 px-5 pb-2 pt-4 pr-12">
        <Dialog.Title class={cn("break-words", todo.completed && "line-through")}
          >{todo.title}</Dialog.Title
        >
        <Dialog.Description class="sr-only">
          {todosCopy.priority[todo.priority]} · {display.fmtDate(todo.dueAt)}
        </Dialog.Description>
      </Dialog.Header>
      <ScrollArea class="h-0 min-h-0 flex-1">
        <div class="grid min-w-0 gap-4 px-5 py-4">
          <div class="min-w-0">
            <p class="text-muted-foreground text-sm">{todosCopy.dueAtLabel}</p>
            <p class="mt-1 text-xl font-semibold tracking-tight">
              {display.fmtDate(todo.dueAt)}
            </p>
            {#if todo.dueAt}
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
                      variant={todo.priority === "high"
                        ? "destructive"
                        : todo.priority === "medium"
                          ? "secondary"
                          : "outline"}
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
            <LazyMarkdownPreview class="min-w-0 break-words text-sm" content={todo.content} />
          {:else}
            <p class="text-muted-foreground text-sm">{todosCopy.contentEmpty}</p>
          {/if}
        </div>
      </ScrollArea>
      <div data-slot="dialog-footer" class="mx-0 mb-0 shrink-0 p-4">
        <div class="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
          <AlertDialog.Root pendingAnnouncement={todosCopy.deleting}>
            <AlertDialog.Trigger
              aria-label={todosCopy.deleteAriaLabel}
              class={cn(buttonVariants({ variant: "destructive" }), "w-full sm:w-auto")}
              disabled={savingIds.has(todo.id)}
              type="button"
            >
              <Trash2 data-icon="inline-start" />
              {todosCopy.delete}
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
            class="w-full sm:w-auto"
            completed={todo.completed}
            saving={savingIds.has(todo.id)}
            savingLabel={todosCopy.saving}
            label={display.todoActionLabel(todo)}
            onclick={() => void toggleTodoCompletion(todo)}
          />
          <Button
            icon={Pencil}
            class="w-full sm:ml-auto sm:w-auto"
            disabled={savingIds.has(todo.id)}
            variant="outline"
            onclick={() => {
              openTodoEditor(todo);
            }}
          >
            {todosCopy.editTitle}
          </Button>
        </div>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}
