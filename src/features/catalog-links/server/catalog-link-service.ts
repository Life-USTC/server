import { USTC_CATALOG_LINKS } from "@/features/catalog-links/lib/catalog-links";
import { withUserDbContext } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";

export const MAX_PINNED_LINKS = 4;

function normalizeUserId(userId: string) {
  const normalized = userId.trim();
  if (!normalized) throw new Error("Catalog link user ID is required");
  return normalized;
}

export function resolveCatalogLinkBySlug(slug: string | null | undefined) {
  const normalizedSlug = slug?.trim();
  if (!normalizedSlug) return null;
  return (
    USTC_CATALOG_LINKS.find((link) => link.slug === normalizedSlug) ?? null
  );
}

export function sanitizeWorkspaceReturnTo(value: string | undefined): string {
  if (!value?.startsWith("/")) return "/";
  if (value.startsWith("//")) return "/";
  if (/[\\\r\n]/.test(value)) return "/";
  return value;
}

export async function recordCatalogLinkClick(userId: string, slug: string) {
  userId = normalizeUserId(userId);
  try {
    await withUserDbContext(userId, (tx) =>
      tx.catalogLinkClick.upsert({
        where: {
          userId_slug: {
            userId,
            slug,
          },
        },
        create: {
          userId,
          slug,
          count: 1,
          lastClickedAt: new Date(),
        },
        update: {
          count: { increment: 1 },
          lastClickedAt: new Date(),
        },
      }),
    );
  } catch (error) {
    logAppEvent(
      "warn",
      "Failed to record catalog link click",
      {
        source: "catalog-links",
        slug,
      },
      error,
    );
  }
}

export async function updateWorkspaceLinkPinState({
  action,
  slug,
  userId,
}: {
  action: "pin" | "unpin";
  slug: string;
  userId: string;
}) {
  userId = normalizeUserId(userId);
  return withUserDbContext(userId, async (tx) => {
    const [state] = await tx.$queryRaw<Array<{ pinnedSlugs: string[] }>>`
      SELECT public.set_workspace_link_pin(${slug}::text, ${action === "pin"}::boolean) AS "pinnedSlugs"
    `;
    return state.pinnedSlugs;
  });
}

export async function getWorkspaceLinkPinnedSlugs(userId: string) {
  userId = normalizeUserId(userId);
  const pins = await withUserDbContext(userId, (tx) =>
    tx.workspaceLinkPin.findMany({
      where: { userId },
      select: { slug: true },
      orderBy: [{ createdAt: "asc" }, { slug: "asc" }],
    }),
  );
  return pins.map(({ slug }) => slug);
}

export function logWorkspaceLinkPinFailure({
  action,
  error,
  slug,
}: {
  action: "pin" | "unpin";
  error: unknown;
  slug: string;
}) {
  logAppEvent(
    "error",
    "Failed to update workspace link pin state",
    {
      source: "catalog-links",
      slug,
      action,
    },
    error,
  );
}
