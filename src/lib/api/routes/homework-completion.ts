import { setHomeworkCompletions } from "@/features/homeworks/server/homework-completion";
import {
  handleRouteError,
  jsonResponse,
  parseResourceIdParam,
  parseRouteJsonBody,
} from "@/lib/api/helpers";
import { updateHomeworkCompletionAction } from "@/lib/api/routes/homework-completion-action";
import {
  homeworkCompletionBatchRequestSchema,
  homeworkCompletionRequestSchema,
} from "@/lib/api/schemas/request-academic-mutation-schemas";
import { requireAuth } from "@/lib/auth/api-auth";

type IdParams = { id: string };

export async function putHomeworkCompletionRoute(
  request: Request,
  params: IdParams,
) {
  const id = parseResourceIdParam(params, "homework");
  if (id instanceof Response) return id;

  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.homework", action: "write" },
  });
  if (auth instanceof Response) return auth;
  const { userId } = auth;

  const parsedBody = await parseRouteJsonBody(
    request,
    homeworkCompletionRequestSchema,
    "Invalid completion payload",
  );
  if (parsedBody instanceof Response) {
    return parsedBody;
  }

  try {
    return await updateHomeworkCompletionAction({
      completed: parsedBody.completed,
      homeworkId: id,
      userId,
    });
  } catch (error) {
    return handleRouteError("Failed to update completion", error);
  }
}

export async function putHomeworkCompletionsRoute(request: Request) {
  const auth = await requireAuth(request, {
    bearerScope: { feature: "workspace.homework", action: "write" },
    rateLimit: { action: "workspace.homework:batch-write", tier: "batch" },
  });
  if (auth instanceof Response) return auth;

  const parsedBody = await parseRouteJsonBody(
    request,
    homeworkCompletionBatchRequestSchema,
    "Invalid completion batch payload",
  );
  if (parsedBody instanceof Response) {
    return parsedBody;
  }

  try {
    return jsonResponse(
      await setHomeworkCompletions({
        items: parsedBody.items,
        userId: auth.userId,
      }),
    );
  } catch (error) {
    return handleRouteError("Failed to update completion batch", error);
  }
}
