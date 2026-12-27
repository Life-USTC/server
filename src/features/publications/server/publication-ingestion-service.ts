import { parsePublicationSourceOrganizationLevel } from "@/features/publications/lib/publication-source-levels";
import { Prisma } from "@/generated/prisma/client";
import type { PublicationIngestionBatchRequest } from "@/lib/api/schemas/request-publication-ingestion-schemas";
import type { PublicationIngestionServicePrincipal } from "@/lib/auth/service-principal";
import { prisma } from "@/lib/db/prisma";
import { isSerializationError } from "@/lib/db/serializable-transaction";
import { writePublicationAnalysis } from "./publication-backfill";
import {
  PUBLICATION_INGESTION_TRANSACTION_MAX_ATTEMPTS,
  PUBLICATION_INGESTION_TRANSACTION_RETRY_DELAY_MS,
  PUBLICATION_INGESTION_TRANSACTION_TIMEOUT_MS,
  type PublicationIngestionBatchResult,
  PublicationIngestionConflictError,
  type PublicationIngestionItemResult,
} from "./publication-ingestion-errors";
import {
  ingestFreshPublications,
  ingestItem,
  planFreshPublicationGroups,
  prepareIndependentRevisions,
  type RegisteredSource,
  result,
  validateSourceDescriptors,
} from "./publication-ingestion-item";
import {
  publicationIngestionPayloadDigest,
  publicationPrincipalKey,
} from "./publication-ingestion-keys";
import {
  flushPublicationLinks,
  type PendingPublicationLinks,
} from "./publication-ingestion-links";
import {
  flushPublicationPointers,
  type PendingPublicationPointers,
} from "./publication-ingestion-pointers";
import { parsePublicationDate } from "./publication-ingestion-revision-semantics";
import { loadIngestionBatchState } from "./publication-ingestion-state";

export { PUBLICATION_INGESTION_BATCH_MAX_ITEMS } from "@/features/publications/lib/publication-ingestion-limits";

export {
  PUBLICATION_INGESTION_TRANSACTION_MAX_ATTEMPTS,
  PUBLICATION_INGESTION_TRANSACTION_RETRY_DELAY_MS,
  PUBLICATION_INGESTION_TRANSACTION_TIMEOUT_MS,
  PublicationIngestionBadRequestError,
  type PublicationIngestionBatchResult,
  PublicationIngestionConflictError,
  type PublicationIngestionItemResult,
} from "./publication-ingestion-errors";

export {
  publicationIngestionPayloadDigest,
  publicationObjectKey,
  publicationPrincipalKey,
} from "./publication-ingestion-keys";

function isUniqueViolation(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function retryDelay(attempt: number) {
  return new Promise((resolve) =>
    setTimeout(
      resolve,
      PUBLICATION_INGESTION_TRANSACTION_RETRY_DELAY_MS * attempt,
    ),
  );
}

function storedResult(
  value: Prisma.JsonValue | null,
): PublicationIngestionBatchResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Stored ingestion result is invalid");
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.batchId !== "string" ||
    typeof record.clientRunId !== "string" ||
    typeof record.payloadDigest !== "string" ||
    !Array.isArray(record.results)
  ) {
    throw new Error("Stored ingestion result is invalid");
  }
  return record as unknown as PublicationIngestionBatchResult;
}

async function registerSources(
  tx: Prisma.TransactionClient,
  sources: PublicationIngestionBatchRequest["sources"],
) {
  const descriptors = sources.map((source) => ({
    ...source,
    organizationLevel:
      source.organizationLevel === undefined
        ? undefined
        : parsePublicationSourceOrganizationLevel(source.organizationLevel),
    hasLimit: source.maxImagesPerPage !== undefined,
  }));

  // Lock each source before reading its publications. Take locks in a stable
  // order across concurrent batches, including when descriptors are partial.
  // Only the image limit distinguishes an explicit null from an omitted field.
  const rows = await tx.$queryRaw<RegisteredSource[]>`
    WITH input AS MATERIALIZED (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(descriptors)}::jsonb) AS s(
        id text, name text, "organizationLevel" "PublicationSourceOrganizationLevel",
        "allowedHosts" text[], "blockedHosts" text[], "seedUrls" text[], aliases text[],
        "discoveryOnly" boolean, "maxImagesPerPage" int, "hasLimit" boolean
      )
    )
    INSERT INTO "PublicationSource" AS current (
      id, name, "organizationLevel", "allowedHosts", "blockedHosts", "seedUrls",
      aliases, "discoveryOnly", "maxImagesPerPage", "updatedAt"
    )
    SELECT id, name, coalesce("organizationLevel", 'unknown'),
      coalesce("allowedHosts", '{}'), coalesce("blockedHosts", '{}'),
      coalesce("seedUrls", '{}'), coalesce(aliases, '{}'),
      coalesce("discoveryOnly", false), "maxImagesPerPage", ${new Date()}
    FROM input ORDER BY id COLLATE "C"
    ON CONFLICT (id) DO UPDATE SET
      name = excluded.name, "updatedAt" = excluded."updatedAt",
      ("organizationLevel", "allowedHosts", "blockedHosts", "seedUrls", aliases,
        "discoveryOnly", "maxImagesPerPage") = (
        SELECT coalesce(i."organizationLevel", current."organizationLevel"),
          coalesce(i."allowedHosts", current."allowedHosts"),
          coalesce(i."blockedHosts", current."blockedHosts"),
          coalesce(i."seedUrls", current."seedUrls"), coalesce(i.aliases, current.aliases),
          coalesce(i."discoveryOnly", current."discoveryOnly"),
          CASE WHEN i."hasLimit" THEN i."maxImagesPerPage" ELSE current."maxImagesPerPage" END
        FROM input i WHERE i.id = excluded.id
      )
    RETURNING id, "allowedHosts", "blockedHosts", "discoveryOnly", enabled
  `;
  return new Map(rows.map((source) => [source.id, source]));
}

async function ingestWithRetry(
  payload: PublicationIngestionBatchRequest,
  payloadDigest: string,
  principalKey: string,
) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const existing = await tx.ingestionBatch.findUnique({
            where: {
              principalKey_batchId: { principalKey, batchId: payload.batchId },
            },
          });
          if (existing) {
            if (existing.payloadDigest !== payloadDigest) {
              throw new PublicationIngestionConflictError(
                "The batch ID was already used with a different payload",
              );
            }
            return storedResult(existing.result);
          }

          validateSourceDescriptors(payload);
          const run = await tx.ingestionRun.upsert({
            where: {
              principalKey_clientRunId: {
                principalKey,
                clientRunId: payload.clientRunId,
              },
            },
            create: {
              clientRunId: payload.clientRunId,
              principalKey,
              observedAt: parsePublicationDate(payload.observedAt),
            },
            update: {
              observedAt: parsePublicationDate(payload.observedAt),
              status: "running",
            },
          });

          const registeredSources = await registerSources(tx, payload.sources);
          const batch = await tx.ingestionBatch.create({
            data: {
              batchId: payload.batchId,
              runId: run.id,
              principalKey,
              payloadDigest,
              itemCount: payload.items.length,
            },
          });

          const state = await loadIngestionBatchState(tx, payload.items);
          const links: PendingPublicationLinks[] = [];
          const pointers: PendingPublicationPointers = new Map();
          const events: Prisma.PublicationEventOutboxCreateManyInput[] = [];
          const freshGroups = payload.revisionPolicy
            ? null
            : planFreshPublicationGroups(
                payload.items,
                registeredSources,
                state,
              );
          const independent = payload.revisionPolicy
            ? undefined
            : await prepareIndependentRevisions(
                tx,
                payload.items,
                registeredSources,
                state,
              );
          const results: PublicationIngestionItemResult[] = [];
          for (let index = 0; index < payload.items.length; index += 1) {
            const fresh = freshGroups?.get(index);
            if (fresh) {
              const created = await ingestFreshPublications(
                tx,
                batch.id,
                fresh,
                links,
                events,
                pointers,
              );
              results.push(...created);
              index += fresh.length - 1;
              continue;
            }
            const item = payload.items[index];
            const source = registeredSources.get(item.sourceId);
            if (!source?.enabled || source.discoveryOnly) {
              results.push(
                result(
                  item,
                  "rejected",
                  null,
                  null,
                  source && !source.enabled
                    ? "source is disabled"
                    : source
                      ? "discovery-only source cannot ingest publications"
                      : "source is not registered in this batch",
                ),
              );
              continue;
            }
            results.push(
              await ingestItem(
                tx,
                batch.id,
                item,
                source,
                state,
                links,
                events,
                pointers,
                payload.revisionPolicy,
                independent,
              ),
            );
          }
          await flushPublicationPointers(tx, pointers);
          await flushPublicationLinks(tx, batch.id, links);
          await writePublicationAnalysis(
            tx,
            links.filter(({ unchanged }) => !unchanged),
          );
          if (events.length > 0) {
            await tx.publicationEventOutbox.createMany({
              data: events,
              skipDuplicates: true,
            });
          }

          const response: PublicationIngestionBatchResult = {
            batchId: payload.batchId,
            clientRunId: payload.clientRunId,
            payloadDigest,
            results,
          };
          await tx.ingestionBatch.update({
            where: { id: batch.id },
            data: { result: response as unknown as Prisma.InputJsonObject },
          });
          await tx.ingestionRun.update({
            where: { id: run.id },
            data: { status: "completed" },
          });
          return response;
        },
        { timeout: PUBLICATION_INGESTION_TRANSACTION_TIMEOUT_MS },
      );
    } catch (error) {
      if (
        !isSerializationError(error) ||
        attempt >= PUBLICATION_INGESTION_TRANSACTION_MAX_ATTEMPTS
      ) {
        throw error;
      }
      await retryDelay(attempt);
    }
  }
}

export async function ingestPublicationBatch(input: {
  payload: PublicationIngestionBatchRequest;
  principal: PublicationIngestionServicePrincipal;
}) {
  const { payload, principal } = input;
  const principalKey = publicationPrincipalKey(principal);
  const payloadDigest = publicationIngestionPayloadDigest(payload);
  try {
    return await ingestWithRetry(payload, payloadDigest, principalKey);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await prisma.ingestionBatch.findUnique({
      where: {
        principalKey_batchId: { principalKey, batchId: payload.batchId },
      },
    });
    if (!existing) throw error;
    if (existing.payloadDigest !== payloadDigest) {
      throw new PublicationIngestionConflictError(
        "The batch ID was already used with a different payload",
      );
    }
    return storedResult(existing.result);
  }
}
