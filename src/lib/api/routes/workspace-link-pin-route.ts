import {
  getWorkspaceLinkPinnedSlugs,
  logWorkspaceLinkPinFailure,
  MAX_PINNED_LINKS,
  resolveCatalogLinkBySlug,
  sanitizeWorkspaceReturnTo,
  updateWorkspaceLinkPinState,
} from "@/features/catalog-links/server/catalog-link-service";
import { setWorkspaceLinkPinStatesBatch } from "@/features/catalog-links/server/workspace-link-pin-batch";
import { jsonResponse, parseRouteJsonBody } from "@/lib/api/helpers";
import { workspaceLinkPinResponseSchema } from "@/lib/api/schemas/misc-response-schema-core";
import {
  workspaceLinkPinBatchRequestSchema,
  workspaceLinkPinRequestSchema,
} from "@/lib/api/schemas/request-user-mutation-schemas";
import { requireExpectedViewer } from "@/lib/auth/api-auth";
import { jsonOrRedirectForPinnedLinks } from "./workspace-link-pin-response";

export async function getWorkspaceLinkPinsRoute(request: Request) {
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.link-pin", action: "read" },
  });
  if (auth instanceof Response) return auth;

  return jsonResponse(
    workspaceLinkPinResponseSchema.parse({
      pinnedSlugs: await getWorkspaceLinkPinnedSlugs(auth.userId),
      maxPinnedLinks: MAX_PINNED_LINKS,
      error: null,
    }),
  );
}

export async function postWorkspaceLinkPinRoute(request: Request) {
  const wantsJson =
    request.headers.get("accept")?.includes("application/json") ?? false;
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.link-pin", action: "write" },
    rateLimit: { action: "workspace.link-pin:write" },
  });

  if (auth instanceof Response) {
    if (auth.status !== 401 && wantsJson) return auth;
    return jsonOrRedirectForPinnedLinks({
      request,
      wantsJson,
      pinnedSlugs: [],
      returnTo: "/",
      status: auth.status,
      error: auth.status === 429 ? "Rate limit exceeded" : null,
    });
  }
  const { userId } = auth;

  const formData = await request.formData().catch(() => null);
  const parsedBody = workspaceLinkPinRequestSchema.safeParse({
    slug: formData?.get("slug"),
    returnTo: formData?.get("returnTo") ?? undefined,
    action: formData?.get("action") ?? undefined,
  });

  if (!parsedBody.success) {
    return jsonOrRedirectForPinnedLinks({
      request,
      wantsJson,
      pinnedSlugs: [],
      returnTo: "/",
      status: 400,
    });
  }

  const { slug } = parsedBody.data;
  const returnTo = sanitizeWorkspaceReturnTo(parsedBody.data.returnTo);
  const action = parsedBody.data.action ?? "pin";
  const link = resolveCatalogLinkBySlug(slug);

  if (!link) {
    return jsonOrRedirectForPinnedLinks({
      request,
      wantsJson,
      pinnedSlugs: await getWorkspaceLinkPinnedSlugs(userId),
      returnTo,
      status: 400,
      error: "invalid_slug",
    });
  }

  try {
    const pinnedSlugs = await updateWorkspaceLinkPinState({
      action,
      slug,
      userId,
    });
    return jsonOrRedirectForPinnedLinks({
      request,
      wantsJson,
      pinnedSlugs,
      returnTo,
    });
  } catch (error) {
    logWorkspaceLinkPinFailure({ action, error, slug });
    return jsonOrRedirectForPinnedLinks({
      request,
      wantsJson,
      pinnedSlugs: [],
      returnTo,
      status: 500,
      error: "Failed to update workspace link pin state",
    });
  }
}

export async function postWorkspaceLinkPinBatchRoute(request: Request) {
  const auth = await requireExpectedViewer(request, {
    bearerScope: { feature: "workspace.link-pin", action: "write" },
    rateLimit: { action: "workspace.link-pin:batch-write", tier: "batch" },
  });
  if (auth instanceof Response) return auth;

  const body = await parseRouteJsonBody(
    request,
    workspaceLinkPinBatchRequestSchema,
    "Invalid batch payload",
  );
  if (body instanceof Response) return body;

  try {
    const result = await setWorkspaceLinkPinStatesBatch({
      items: body.items,
      userId: auth.userId,
    });
    if (!result.ok) {
      return jsonResponse(
        workspaceLinkPinResponseSchema.parse({
          pinnedSlugs: [],
          maxPinnedLinks: MAX_PINNED_LINKS,
          error: `Invalid catalog link slug: ${result.slug}`,
        }),
        { status: 400 },
      );
    }

    return jsonResponse(
      workspaceLinkPinResponseSchema.parse({
        pinnedSlugs: result.pinnedSlugs,
        maxPinnedLinks: MAX_PINNED_LINKS,
        error: null,
      }),
    );
  } catch (error) {
    const lastItem = body.items.at(-1);
    logWorkspaceLinkPinFailure({
      action: lastItem?.action ?? "pin",
      error,
      slug: body.items.map((item) => item.slug).join(","),
    });
    return jsonResponse(
      workspaceLinkPinResponseSchema.parse({
        pinnedSlugs: [],
        maxPinnedLinks: MAX_PINNED_LINKS,
        error: "Failed to update workspace link pin state",
      }),
      { status: 500 },
    );
  }
}
