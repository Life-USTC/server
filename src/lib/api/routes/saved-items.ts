import {
  getSavedItemState,
  listSavedItems,
  readableSavedTypes,
  savedItemRequirement,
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
  prefersJsonVariant,
  unauthorized,
} from "@/lib/api/helpers";
import { requireExpectedViewer } from "@/lib/auth/api-auth";
import { hasRequiredFeatureScope } from "@/lib/oauth/scope-registry";
import { getRequestLocale } from "./request-locale";

const favoritesType = "application/vnd.life-ustc.favorites+json";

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
  // Older readers have a closed six-type enum. Asking for an organizer
  // explicitly also selects the representation that can express it.
  const expanded =
    prefersJsonVariant(request, favoritesType) ||
    (params ? params.type : query.get("type")) === "organizer";
  const response = {
    headers: {
      Vary: "Accept",
      "Content-Type": expanded ? favoritesType : "application/json",
    },
  };
  try {
    if (!params) {
      const input = savedItemSearchParams.safeParse(Object.fromEntries(query));
      if (!input.success || new Set(query.keys()).size !== query.size)
        return errorResponse("Invalid saved item filters", 400);
      const allowed = readableSavedTypes(auth).filter(
        (type) => expanded || type !== "organizer",
      );
      if (input.data.type && !allowed.includes(input.data.type))
        return unauthorized();
      return jsonResponse(
        await listSavedItems(
          auth.userId,
          input.data,
          getRequestLocale(request),
          allowed,
        ),
        response,
      );
    }
    const target = savedTarget.safeParse(params);
    if (!target.success || query.size)
      return errorResponse("Invalid saved item target", 400);
    if (
      auth.kind === "oauth" &&
      !hasRequiredFeatureScope(
        auth.scopes,
        savedItemRequirement(target.data.type, read ? "read" : "write"),
      )
    )
      return unauthorized();
    const result = read
      ? await getSavedItemState(auth.userId, target.data)
      : await setSavedItem(auth.userId, target.data, request.method === "PUT");
    return result
      ? jsonResponse(result, response)
      : errorResponse("Saved item target not found", 404);
  } catch (error) {
    return handleRouteError("Unable to process saved items", error);
  }
}
