<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onMount, tick } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { goto, replaceState } from "$app/navigation";
import { page } from "$app/state";
import { referenceDate } from "../lib/overview-dates";
import { deleteTodoById, updateTodoCompletion } from "../lib/todos/api";
import { replaceTodoById, sortTodosByDeadline } from "../lib/todos/state";
import { createTodoTabDisplayActions } from "../lib/todos/tab-display";
import type {
  SignedWorkspaceData,
  TodoItem,
} from "../lib/workspace-controller-types";
import { todoDetailHash, todoIdFromHash } from "../lib/workspace-nav";
import {
  filterWorkspaceTable,
  todoTableFields,
} from "../lib/workspace-task-table-filters";
import TodoDetailDialog from "./TodoDetailDialog.svelte";
import TodoFormDialog from "./TodoFormDialog.svelte";
import TodosCollection from "./TodosCollection.svelte";
import WorkspaceFilteredList from "./WorkspaceFilteredList.svelte";

let {
  signedData,
  showCreateTodo = $bindable(),
}: {
  signedData: SignedWorkspaceData<"todos">;
  showCreateTodo: boolean;
} = $props();

const commonCopy = $derived(signedData.copy.common);
let source = $state<App.PageState["todoSource"]>();
onMount(() => {
  const { todoSource, ...state } = page.state;
  if (!todoSource) return;
  replaceState(page.url.href, state);
  if (todoSource.owner !== signedData.navStats.user.id) return;
  source = todoSource;
  showCreateTodo = true;
});
const todosCopy = $derived(signedData.copy.todos);
let todoItems = $derived(signedData.todos ?? []);
let editingTodo = $state<TodoItem | null>(null);
const currentURL = $derived(page.shallow?.url ?? page.url);
const selectedId = $derived(todoIdFromHash(currentURL.hash));
const selectedTodo = $derived(
  todoItems.find((item) => item.id === selectedId) ?? null,
);
const savingIds = new SvelteSet<string>();
let failedUpdateId = $state<string | null>(null);

let applied = $state<Record<string, string>>({ completion: "incomplete" });
const fields = $derived(todoTableFields({ todos: todosCopy }));
const filteredTodos = $derived(
  sortTodosByDeadline(filterWorkspaceTable(todoItems, fields, applied)),
);
const display = $derived(
  createTodoTabDisplayActions({
    workspaceCopy: signedData.copy.workspace,
    locale: signedData.locale,
    referenceDate: referenceDate(signedData.referenceNow),
    sectionCopy: signedData.copy.sectionDetail,
    todosCopy,
  }),
);
let panel: HTMLElement | undefined;

function selectTodo(todo: TodoItem | null) {
  const next = new URL(currentURL.href);
  next.hash = todoDetailHash(todo?.id ?? null, next.hash);
  return goto(next, { shallow: true, replace: true, state: page.state });
}

async function focusList(id?: string | null) {
  await tick();
  if (
    !panel?.isConnected ||
    selectedId !== null ||
    editingTodo ||
    showCreateTodo
  )
    return;

  // Both layouts are mounted, but a filtered task may have no visible title.
  if (id) {
    const titles = panel.querySelectorAll<HTMLButtonElement>(
      `[data-todo-id="${CSS.escape(id)}"]`,
    );
    for (const title of titles) {
      if (title.getClientRects().length) return title.focus();
    }
  }
  panel.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
}

async function closeDetail() {
  const id = selectedId;
  await selectTodo(null);
  await focusList(id);
}

async function openTodoEditor(todo: TodoItem) {
  if (selectedId !== null) await selectTodo(null);
  if (panel?.isConnected) editingTodo = todo;
}

async function toggleTodoCompletion(todo: TodoItem) {
  if (savingIds.has(todo.id)) return;
  const next = { ...todo, completed: !todo.completed };
  failedUpdateId = null;
  savingIds.add(todo.id);
  todoItems = replaceTodoById(todoItems, next);
  try {
    await updateTodoCompletion({
      completed: next.completed,
      todoId: todo.id,
    });
    if (!panel?.isConnected) return;
    toast.success(
      next.completed ? todosCopy.completeSuccess : todosCopy.uncompleteSuccess,
    );
  } catch {
    todoItems = replaceTodoById(todoItems, todo);
    failedUpdateId = todo.id;
  } finally {
    savingIds.delete(todo.id);
  }
}

async function deleteFromDetail(todo: TodoItem) {
  const index = filteredTodos.findIndex((item) => item.id === todo.id);
  await deleteTodoById(todo.id);
  if (!panel?.isConnected) return;
  const stillSelected = selectedId === todo.id;
  if (stillSelected) await selectTodo(null);
  if (failedUpdateId === todo.id) failedUpdateId = null;
  todoItems = todoItems.filter((item) => item.id !== todo.id);
  if (!stillSelected || !panel?.isConnected) return;
  toast.success(todosCopy.deleteSuccess);
  const neighbor =
    index < 0 ? null : (filteredTodos[index] ?? filteredTodos.at(-1));
  await focusList(neighbor?.id);
}
</script>

<section bind:this={panel} class="grid gap-4">
  {#if selectedId !== null && !selectedTodo}
    <Alert.Message>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{todosCopy.linkUnavailable}</span>
        <Button variant="outline" size="sm" class="min-h-11 md:min-h-8" onclick={closeDetail}>
          {todosCopy.backToList}
        </Button>
      </div>
    </Alert.Message>
  {/if}
  {#if failedUpdateId && failedUpdateId !== selectedId}
    <Alert.Message variant="destructive">{todosCopy.saveFailed}</Alert.Message>
  {/if}

  <WorkspaceFilteredList id="todo-table-filters" {fields} copy={commonCopy} bind:applied>
    {#snippet results(reset)}
      <TodosCollection
        emptyTitle={commonCopy.taskFilters.emptyTodos}
        {filteredTodos}
        hasTodoItems={todoItems.length > 0}
        onClearFilter={reset}
        {display}
        {openTodoEditor}
        onSelect={selectTodo}
        {savingIds}
        {todosCopy}
        {toggleTodoCompletion}
      />
    {/snippet}
  </WorkspaceFilteredList>

  {#if showCreateTodo || editingTodo}
    <TodoFormDialog
      {source}
      duplicate={todoItems.some((item) => source && item.content?.includes(`<${source.href}>`))}
      viewerId={signedData.navStats.user.id}
      commentsCopy={signedData.copy.comments}
      {todosCopy}
      todo={editingTodo}
      onClose={() => {
        const edited = editingTodo;
        source = undefined;
        showCreateTodo = false;
        editingTodo = null;
        if (edited) void focusList(edited.id);
      }}
    />
  {/if}

  {#key selectedId}
    <TodoDetailDialog
      closeLabel={commonCopy.close}
      saveFailed={failedUpdateId === selectedId}
      deleteTodo={deleteFromDetail}
      {display}
      onClose={closeDetail}
      {openTodoEditor}
      todo={selectedTodo}
      {savingIds}
      {todosCopy}
      {toggleTodoCompletion}
    />
  {/key}
</section>
