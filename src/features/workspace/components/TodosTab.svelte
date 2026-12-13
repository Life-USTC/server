<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { tick } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import * as Alert from "#lib/components/ui/alert/index.js";
import { referenceDate } from "../lib/overview-dates";
import { deleteTodoById, updateTodoCompletion } from "../lib/todos/api";
import { replaceTodoById } from "../lib/todos/state";
import { createTodoTabDisplayActions } from "../lib/todos/tab-display";
import type {
  SignedWorkspaceData,
  TodoItem,
} from "../lib/workspace-controller-types";
import {
  filterTodoTable,
  todoTableFields,
} from "../lib/workspace-task-table-filters";
import TodoDetailDialog from "./TodoDetailDialog.svelte";
import TodoFormDialog from "./TodoFormDialog.svelte";
import TodosCollection from "./TodosCollection.svelte";
import WorkspaceTaskFilterToolbar from "./WorkspaceTaskFilterToolbar.svelte";

let {
  signedData,
  showCreateTodo = $bindable(),
}: {
  signedData: SignedWorkspaceData;
  showCreateTodo: boolean;
} = $props();

const commonCopy = $derived(signedData.copy.common);
const todosCopy = $derived(signedData.copy.todos);
let todoItems = $derived(signedData.todos ?? []);
let editingTodo = $state<TodoItem | null>(null);
let selectedId = $state<string | null>(null);
const selectedTodo = $derived(
  todoItems.find((item) => item.id === selectedId) ?? null,
);
const savingIds = new SvelteSet<string>();
let todoActionError = $state("");

let applied = $state<Record<string, string>>({ completion: "incomplete" });
let draft = $state<Record<string, string>>({ completion: "incomplete" });
const fields = $derived(todoTableFields({ todos: todosCopy }));
const filteredTodos = $derived(filterTodoTable(todoItems, fields, applied));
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
let detailTrigger: HTMLButtonElement | undefined;

function selectTodo(todo: TodoItem, trigger: HTMLButtonElement) {
  detailTrigger = trigger;
  selectedId = todo.id;
}

async function closeDetail() {
  selectedId = null;
  await tick();
  detailTrigger?.focus();
}

function openTodoEditor(todo: TodoItem) {
  selectedId = null;
  editingTodo = todo;
}

async function toggleTodoCompletion(todo: TodoItem) {
  if (savingIds.has(todo.id)) return;
  const next = { ...todo, completed: !todo.completed };
  todoActionError = "";
  savingIds.add(todo.id);
  todoItems = replaceTodoById(todoItems, next);
  try {
    await updateTodoCompletion({
      completed: next.completed,
      todoId: todo.id,
    });
    toast.success(
      next.completed ? todosCopy.completeSuccess : todosCopy.uncompleteSuccess,
    );
  } catch {
    todoItems = replaceTodoById(todoItems, todo);
    todoActionError = todosCopy.saveFailed;
  } finally {
    savingIds.delete(todo.id);
  }
}

async function deleteFromDetail(todo: TodoItem) {
  const index = filteredTodos.findIndex((item) => item.id === todo.id);
  todoActionError = "";
  await deleteTodoById(todo.id);
  if (selectedId !== todo.id) return;
  selectedId = null;
  todoItems = todoItems.filter((item) => item.id !== todo.id);
  toast.success(todosCopy.deleteSuccess);
  await tick();
  if (!panel) return;

  // The old trigger no longer exists. Restore focus in the visible layout.
  const titles = Array.from(
    panel.querySelectorAll<HTMLButtonElement>('[data-slot="todo-title"]'),
  ).filter((button) => button.getClientRects().length);
  const target =
    titles[index] ??
    titles.at(-1) ??
    panel.querySelector<HTMLInputElement>('input[type="search"]');
  target?.focus();
}

function clearTodoFilter() {
  draft = {};
  applied = {};
}
</script>

<section bind:this={panel} class="grid gap-4">
  {#if todoActionError}
    <Alert.Message variant="destructive">{todoActionError}</Alert.Message>
  {/if}

  <WorkspaceTaskFilterToolbar id="todo-table-filters" {fields} commonNames={["completion", "priority", "dueAt"]} bind:draft bind:applied copy={commonCopy} onreset={clearTodoFilter} />
  <TodosCollection
    emptyTitle={commonCopy.taskFilters.emptyTodos}
    {filteredTodos}
    hasTodoItems={todoItems.length > 0}
    onClearFilter={clearTodoFilter}
    {display}
    {openTodoEditor}
    onSelect={selectTodo}
    {savingIds}
    {todosCopy}
    {toggleTodoCompletion}
  />

  {#if showCreateTodo || editingTodo}
    <TodoFormDialog
      commentsCopy={signedData.copy.comments}
      {todosCopy}
      todo={editingTodo}
      onClose={() => {
        showCreateTodo = false;
        editingTodo = null;
      }}
    />
  {/if}

  <TodoDetailDialog
    deleteTodo={deleteFromDetail}
    {display}
    onClose={closeDetail}
    {openTodoEditor}
    todo={selectedTodo}
    {savingIds}
    {todosCopy}
    {toggleTodoCompletion}
  />
</section>
