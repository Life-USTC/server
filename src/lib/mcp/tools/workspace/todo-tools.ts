import * as z from "zod";
import {
  todoContentSchema,
  todoDueAtInputSchema,
  todoPrioritySchema,
  todoTitleSchema,
} from "@/features/todos/lib/todo-schema";
import {
  createTodo,
  deleteOwnedTodo,
  listTodoSummary,
  updateOwnedTodo,
} from "@/features/todos/server/todo-service";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { mcpModeInputSchema, parseOptionalFieldDate } from "../_shared/helpers";
import { ownedJsonTools } from "../_shared/owned-tools";

export function registerTodoTools(server: McpToolRegistrar) {
  const tool = ownedJsonTools(server);
  const target = z.string().trim().min(1);
  tool(
    "workspace_todo_list",
    "List todos. Incomplete items appear first by default. Returns counts (incomplete, completed, overdue) plus the todo list.",
    {
      includeCompleted: z.boolean().default(false),
      limit: z.number().int().min(1).max(200).default(50),
      mode: mcpModeInputSchema,
    },
    (userId, { includeCompleted, limit }) =>
      listTodoSummary({
        filters: includeCompleted ? undefined : { completed: false },
        userId,
        take: limit,
      }),
  );
  tool(
    "workspace_todo_create",
    "Create a new personal todo.",
    {
      title: todoTitleSchema,
      content: todoContentSchema,
      priority: todoPrioritySchema.default("medium"),
      dueAt: todoDueAtInputSchema,
      mode: mcpModeInputSchema,
    },
    async (userId, { dueAt, ...input }) => {
      const parsed = parseOptionalFieldDate("dueAt", dueAt);
      if (!parsed.ok) return parsed.result.structuredContent;
      const todo = await createTodo({ ...input, dueAt: parsed.value, userId });
      return { success: true, id: todo.id };
    },
  );
  tool(
    "workspace_todo_update",
    "Update a todo by ID. Returns the updated todo snapshot. Only the owner can update.",
    {
      id: target,
      title: todoTitleSchema.optional(),
      content: todoContentSchema,
      priority: todoPrioritySchema.optional(),
      dueAt: todoDueAtInputSchema,
      completed: z.boolean().optional(),
      mode: mcpModeInputSchema,
    },
    async (userId, { id, dueAt, ...input }) => {
      const parsed = parseOptionalFieldDate(
        "dueAt",
        dueAt,
        dueAt !== undefined,
      );
      if (!parsed.ok) return parsed.result.structuredContent;
      const result = await updateOwnedTodo({
        id,
        userId,
        data: { ...input, dueAt: parsed.value },
      });
      return result.ok
        ? { success: true, todo: result.todo }
        : {
            success: false,
            error: result.error,
            message:
              result.error === "not_found" ? "Todo not found" : "No changes",
          };
    },
  );
  tool(
    "workspace_todo_delete",
    "Delete a todo by ID. Only the owner can delete.",
    { id: target, mode: mcpModeInputSchema },
    async (userId, { id }) => {
      const result = await deleteOwnedTodo(id, userId);
      return result.ok
        ? { success: true }
        : { success: false, error: result.error, message: "Todo not found" };
    },
  );
}
