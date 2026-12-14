import {
  getCatalogLinkPreferences,
  getSignedInCatalogLinksData,
} from "@/features/catalog-links/server/catalog-link-data";
import { matchesExpectedViewer } from "@/lib/api/expected-viewer";
import {
  privateSessionJson,
  rejectBearerOnSessionRoute,
} from "@/lib/api/internal-session-response";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, request, url }) => {
  const rejected = rejectBearerOnSessionRoute(request);
  if (rejected) return rejected;

  const userId = locals.authUser?.id;
  if (!userId) return privateSessionJson({ signedIn: false, links: null });
  if (!matchesExpectedViewer(request, userId)) {
    return privateSessionJson(
      { signedIn: false, links: null },
      { status: 409 },
    );
  }
  try {
    if (url.searchParams.get("view") === "preferences") {
      const preferences = await getCatalogLinkPreferences(userId);
      return privateSessionJson({ signedIn: true, ...preferences });
    }
    // Previously loaded pages expect the complete localized directory.
    const result = await getSignedInCatalogLinksData(userId, locals.locale);
    return privateSessionJson({
      signedIn: true,
      links: result.catalogLinks,
    });
  } catch {
    return privateSessionJson(
      { error: "Failed to load link preferences" },
      { status: 500 },
    );
  }
};
