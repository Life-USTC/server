import {
  getSavedItemState,
  listSavedItems,
  setSavedItem,
} from "@/features/saved-items/server/saved-items";
import {
  savedItemSearchParams,
  savedTarget,
} from "@/features/saved-items/server/schema";
import {
  errorResponse,
  handleRouteError,
  jsonResponse,
} from "@/lib/api/helpers";
import { requireExpectedViewer } from "@/lib/auth/api-auth";
import { getRequestLocale } from "./request-locale";

export async function savedItemsRoute(
  request: Request,
  params?: Record<string, string | undefined>,
) {
  const read = request.method === "GET" || request.method === "HEAD";
  const auth = await requireExpectedViewer(request, {
    bearerScope: {
      feature: "workspace.saved-item",
      action: read ? "read" : "write",
    },
  });
  if (auth instanceof Response) return auth;
  const query = new URL(request.url).searchParams;
  try {
    if (!params) {
      const input = savedItemSearchParams.safeParse(Object.fromEntries(query));
      if (!input.success || new Set(query.keys()).size !== query.size)
        return errorResponse("Invalid saved item filters", 400);
      return jsonResponse(
        await listSavedItems(
          auth.userId,
          input.data,
          getRequestLocale(request),
        ),
      );
    }
    const target = savedTarget.safeParse(params);
    if (!target.success || query.size)
      return errorResponse("Invalid saved item target", 400);
    const result = read
      ? await getSavedItemState(auth.userId, target.data)
      : await setSavedItem(auth.userId, target.data, request.method === "PUT");
    return result
      ? jsonResponse(result)
      : errorResponse("Saved item target not found", 404);
  } catch (error) {
    return handleRouteError("Unable to process saved items", error);
  }
}
