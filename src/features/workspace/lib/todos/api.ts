import { apiClient } from "@/lib/api/client";

export const TODO_WRITE_TIMEOUT_MS = 15_000;

export async function updateTodoCompletion({
  todoId,
  completed,
}: {
  completed: boolean;
  todoId: string;
}) {
  const result = await apiClient.PATCH<{ success: true }>(
    `/api/workspace/todos/${todoId}`,
    {
      body: { completed },
      signal: AbortSignal.timeout(TODO_WRITE_TIMEOUT_MS),
    },
  );
  if (result.data?.success !== true) {
    throw new Error("Todo update not confirmed");
  }
}

export async function deleteTodoById(todoId: string) {
  const result = await apiClient.DELETE<{ success: true }>(
    `/api/workspace/todos/${todoId}`,
    {
      signal: AbortSignal.timeout(TODO_WRITE_TIMEOUT_MS),
    },
  );
  if (result.data?.success !== true) {
    throw new Error("Todo deletion not confirmed");
  }
}
