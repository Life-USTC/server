<script lang="ts">
import Pencil from "@lucide/svelte/icons/pencil";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import MoreActionsMenu from "#lib/components/MoreActionsMenu.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import TableIconButton from "#lib/components/TableIconButton.svelte";
import TableRowActions from "#lib/components/TableRowActions.svelte";
import TaskCompletionButton from "#lib/components/TaskCompletionButton.svelte";
import TruncatedText from "#lib/components/TruncatedText.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import type {
  WorkspaceTodoItem,
  WorkspaceTodosCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { todoPriorityVariant } from "../lib/todos/display";
import type { TodoDisplay } from "../lib/todos/tab-display";
import TodoOriginLink from "./TodoOriginLink.svelte";

let {
  ready,
  display,
  hasTodoItems,
  emptyTitle,
  onClearFilter,
  filteredTodos,
  openTodoEditor,
  onSelect,
  savingIds,
  todosCopy,
  toggleTodoCompletion,
}: {
  ready: boolean;
  display: TodoDisplay;
  hasTodoItems: boolean;
  emptyTitle: string;
  onClearFilter: () => void;
  filteredTodos: WorkspaceTodoItem[];
  openTodoEditor: (todo: WorkspaceTodoItem) => void;
  onSelect: (todo: WorkspaceTodoItem) => void;
  savingIds: ReadonlySet<string>;
  todosCopy: WorkspaceTodosCopy;
  toggleTodoCompletion: (todo: WorkspaceTodoItem) => void | Promise<void>;
} = $props();
</script>

{#snippet completion(todo: WorkspaceTodoItem)}
  <TaskCompletionButton
    iconOnly
    completed={todo.completed}
    saving={savingIds.has(todo.id)}
    savingLabel={todosCopy.saving}
    label={display.todoActionLabel(todo)}
    onclick={() => void toggleTodoCompletion(todo)}
  />
{/snippet}

{#snippet priority(todo: WorkspaceTodoItem)}
  <Badge
    variant={todoPriorityVariant[todo.priority]}
  >
    {todosCopy.priority[todo.priority]}
  </Badge>
{/snippet}

{#snippet emptyState()}
  <CollectionEmpty variant="filter-clear"
    title={hasTodoItems ? todosCopy.filterEmptyTitle : emptyTitle}
    description={hasTodoItems ? todosCopy.filterEmptyDescription : ""}
    clearFilterLabel={todosCopy.clearFilter}
    onClearFilter={hasTodoItems ? onClearFilter : undefined}
  />
{/snippet}

<ResponsiveCollection workspace>
  {#snippet mobile()}
    <div class="min-w-0">
      {#if filteredTodos.length > 0}
        <Item.Group rows>
          {#each filteredTodos as todo (todo.id)}
            <MobileListCard>
              <Item.Content class="min-w-0 gap-1">
                <Item.Title class="line-clamp-none w-full min-w-0">
                  <button
                    class="flex min-h-11 w-full min-w-0 max-w-full items-center text-left underline-offset-4 hover:underline"
                    type="button"
                    disabled={!ready}
                    data-slot="todo-title"
                    data-todo-id={todo.id}
                    onclick={() => onSelect(todo)}
                  >
                    <span
                      class:line-through={todo.completed}
                      class="line-clamp-2 min-w-0 max-w-full break-words"
                    >{todo.title}</span>
                  </button>
                </Item.Title>
                <TodoOriginLink origin={todo.origin} labels={todosCopy.origin} />
                <Item.Description
                  class="line-clamp-none flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 break-words"
                >
                  <span class="max-w-full break-words">{display.fmtDate(todo.dueAt)}</span>
                  <span aria-hidden="true">·</span>
                  {@render priority(todo)}
                  <Badge variant="ghost">{display.todoStatus(todo)}</Badge>
                </Item.Description>
              </Item.Content>
              <Item.Actions class="shrink-0 self-start">
                {@render completion(todo)}
                <MoreActionsMenu label={todosCopy.editAriaLabel}>
                  <DropdownMenu.Group>
                    <DropdownMenu.Item disabled={savingIds.has(todo.id)} onSelect={() => openTodoEditor(todo)}>
                      <Pencil />
                      {todosCopy.editTitle}
                    </DropdownMenu.Item>
                  </DropdownMenu.Group>
                </MoreActionsMenu>
              </Item.Actions>
            </MobileListCard>
          {/each}
        </Item.Group>
      {:else}
        {@render emptyState()}
      {/if}
    </div>
  {/snippet}
  {#snippet desktop()}
    <Table class="min-w-0 w-full">
      <thead>
        <tr>
          <th>{todosCopy.titleLabel}</th>
          <th>{todosCopy.priorityLabel}</th>
          <th>{todosCopy.dueAtLabel}</th>
          <th>
            <span class="sr-only">{todosCopy.editAriaLabel}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {#each filteredTodos as todo (todo.id)}
          <tr class="group">
            <td>
              <button
                class="block min-h-11 min-w-0 max-w-full text-left font-medium hover:underline"
                class:line-through={todo.completed}
                type="button"
                disabled={!ready}
                data-slot="todo-title"
                data-todo-id={todo.id}
                onclick={() => onSelect(todo)}
              >
                <TruncatedText text={todo.title} lines={2} />
              </button>
              <TodoOriginLink origin={todo.origin} labels={todosCopy.origin} />
            </td>
            <td>
              {@render priority(todo)}
            </td>
            <td>
              {display.fmtDate(todo.dueAt)}
            </td>
            <td>
              <TableRowActions>
                {@render completion(todo)}
                <TableIconButton
                  label={todosCopy.editTitle}
                  variant="outline"
                  disabled={savingIds.has(todo.id)}
                  onclick={() => openTodoEditor(todo)}
                  icon={Pencil}
                />
              </TableRowActions>
            </td>
          </tr>
        {:else}
          <tr class="hover:bg-transparent">
            <td class="p-0" colspan={4}>
              {@render emptyState()}
            </td>
          </tr>
        {/each}
      </tbody>
    </Table>
  {/snippet}
</ResponsiveCollection>
