import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import {
  getCloudflareRuntimeContext,
  runCloudflareTraceSpan,
} from "@/lib/ports/runtime";

// Bump whenever a cached catalog payload changes shape or ordering, even if source data is unchanged.
// Shared by list/detail L1, colo, and KV keys; never reuse an older payload revision.
const CATALOG_PAYLOAD_SCHEMA_REVISION = "schema2";
const BOOTSTRAP_REVISION = "bootstrap";

type CatalogRevisionScope = "global" | "section";
type CatalogRevisionState = { revision: string; youngSyncedAt: string | null };

const revisionRequestCacheKeys = {
  global: Symbol("catalog-detail-revision"),
  section: Symbol("section-page-revision"),
};

/** Memoize only within this request; a new render must see committed imports. */
function getCatalogRevisionState(
  scope: CatalogRevisionScope,
): Promise<CatalogRevisionState> {
  const revisionRequestCacheKey = revisionRequestCacheKeys[scope];
  const cache = getCloudflareRuntimeContext()?.cache;
  const existing = cache?.get(revisionRequestCacheKey) as
    | Promise<CatalogRevisionState>
    | undefined;
  if (existing) return existing;
  const state = loadCatalogRevisionState(scope).catch((error) => {
    cache?.delete(revisionRequestCacheKey);
    throw error;
  });
  cache?.set(revisionRequestCacheKey, state);
  return state;
}

export async function getCatalogDetailCacheRevision(
  scope: CatalogRevisionScope = "global",
): Promise<string> {
  return (await getCatalogRevisionState(scope)).revision;
}

export async function getCatalogYoungSyncedAt(): Promise<string | null> {
  return (await getCatalogRevisionState("global")).youngSyncedAt;
}

async function loadCatalogRevisionState(
  scope: CatalogRevisionScope,
): Promise<CatalogRevisionState> {
  const state = await runCloudflareTraceSpan(
    "cache.catalog_revision.read",
    {
      "cache.layer": "origin",
      "cache.namespace": "catalog:revision",
    },
    async (span) => {
      try {
        // Even a data-cache hit needs this fresh revision. Use the driver
        // directly so that read does not deserialize the full Prisma schema.
        const state = await withRuntimeDatabaseAdapter(
          "app",
          async (adapter) => {
            const result = await adapter.queryRaw({
              sql:
                scope === "section"
                  ? `SELECT COALESCE(core."snapshotSha256", g."snapshotSha256"),
                          COALESCE(core."updatedAt", g."updatedAt"),
                          core.id IS NOT NULL
                   FROM "StaticImportState" g
                   LEFT JOIN "StaticImportState" source
                     ON source.id = 'section-page-core-source'
                    AND source."snapshotSha256" = g."snapshotSha256"
                    AND source."transformRevision" = g."transformRevision"
                   LEFT JOIN "StaticImportState" core
                     ON core.id = 'section-page-core'
                    AND core."transformRevision" = source."transformRevision"
                   WHERE g.id = $1`
                  : 'SELECT "snapshotSha256", "updatedAt", FALSE, "youngSyncedAt" FROM "StaticImportState" WHERE "id" = $1',
              args: ["global"],
              argTypes: [{ scalarType: "string", arity: "scalar" }],
            });
            const row = result.rows[0] as
              | [
                  snapshotSha256: string,
                  updatedAt: string,
                  coreRevision: boolean,
                  youngSyncedAt?: string | null,
                ]
              | undefined;
            if (scope === "section") {
              span?.setAttribute(
                "cache.revision.source",
                row ? (row[2] ? "section" : "global") : "bootstrap",
              );
            }
            if (!row) return null;
            // PrismaPg normalizes PostgreSQL timestamps to UTC strings.
            const updatedAt = new Date(row[1]);
            if (!Number.isFinite(updatedAt.getTime())) {
              throw new Error("Invalid catalog revision timestamp");
            }
            return { snapshotSha256: row[0], updatedAt, youngSyncedAt: row[3] };
          },
        );
        span?.setAttribute("cache.outcome", "success");
        return state;
      } catch (error) {
        span?.setAttribute("cache.outcome", "error");
        throw error;
      }
    },
  );
  const dataRevision = state
    ? `${state.snapshotSha256.slice(0, 16)}-${state.updatedAt.getTime().toString(36)}`
    : BOOTSTRAP_REVISION;
  return {
    revision: `${CATALOG_PAYLOAD_SCHEMA_REVISION}:${dataRevision}`,
    youngSyncedAt: state?.youngSyncedAt ?? null,
  };
}
