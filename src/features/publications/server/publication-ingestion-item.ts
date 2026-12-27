import { Prisma } from "@/generated/prisma/client";
import type { PublicationIngestionBatchRequest } from "@/lib/api/schemas/request-publication-ingestion-schemas";
import {
  PublicationIngestionBadRequestError,
  type PublicationIngestionItemResult,
} from "./publication-ingestion-errors";
import type { PendingPublicationLinks } from "./publication-ingestion-links";
import type { PendingPublicationPointers } from "./publication-ingestion-pointers";
import {
  incomingRevisionSemanticsKey,
  parseOptionalPublicationDate,
  parsePublicationDate,
  validatePublicationImageSources,
} from "./publication-ingestion-revision-semantics";
import {
  type IngestionBatchState,
  publicationIdentity,
  rememberRevision,
  revisionIdentity,
} from "./publication-ingestion-state";

type TransactionClient = Prisma.TransactionClient;

export type RegisteredSource = {
  id: string;
  allowedHosts: string[];
  blockedHosts: string[];
  discoveryOnly: boolean;
  enabled: boolean;
};

type PublicationIngestionItem =
  PublicationIngestionBatchRequest["items"][number];
type ActivePublicationItem = Extract<
  PublicationIngestionItem,
  { tombstone: false }
>;

function hostMatches(hostname: string, configuredHost: string) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const configured = configuredHost.toLowerCase().trim().replace(/\.$/, "");
  return host === configured || host.endsWith(`.${configured}`);
}

function sourceAllowsUrl(source: RegisteredSource, value: string) {
  const url = new URL(value);
  const blocked = source.blockedHosts.some((host) =>
    hostMatches(url.hostname, host),
  );
  if (blocked) return false;
  // A source with no configured host restriction is allowed for a trusted
  // administrator descriptor. Existing persisted restrictions are reused when
  // a minimal descriptor is sent.
  if (!source.allowedHosts.length) return true;
  return source.allowedHosts.some((host) => hostMatches(url.hostname, host));
}

export function validateSourceDescriptors(
  payload: PublicationIngestionBatchRequest,
) {
  const sources = new Set<string>();
  for (const source of payload.sources) {
    if (sources.has(source.id)) {
      throw new PublicationIngestionBadRequestError(
        `Duplicate publication source: ${source.id}`,
      );
    }
    sources.add(source.id);
  }
}

function jsonValue(value: Record<string, unknown> | null | undefined) {
  return value === null || value === undefined
    ? Prisma.JsonNull
    : (value as Prisma.InputJsonObject);
}

function maxDate(left: Date, right: Date) {
  return left.getTime() >= right.getTime() ? left : right;
}

export function result(
  item: Pick<
    PublicationIngestionItem,
    "canonicalUrl" | "revisionHash" | "sourceId"
  >,
  status: PublicationIngestionItemResult["status"],
  publicationId: string | null,
  revisionId: string | null,
  error?: string,
): PublicationIngestionItemResult {
  return {
    canonicalUrl: item.canonicalUrl,
    revisionHash: item.revisionHash,
    sourceId: item.sourceId,
    status,
    publicationId,
    revisionId,
    ...(error ? { error } : {}),
  };
}

function initialData(item: ActivePublicationItem, observedAt: Date) {
  const revision = revisionData(item, observedAt);
  return {
    publication: {
      sourceId: item.sourceId,
      canonicalUrl: item.canonicalUrl,
      title: revision.title,
      publishedAt: revision.publishedAt,
      summary: revision.summary,
      publicationType: revision.publicationType,
      firstSeenAt: observedAt,
      lastSeenAt: observedAt,
    },
    revision,
  };
}

function revisionData(item: ActivePublicationItem, observedAt: Date) {
  return {
    revisionHash: item.revisionHash,
    observedAt,
    title: item.title,
    author: item.author ?? null,
    reporter: item.reporter ?? null,
    editor: item.editor ?? null,
    originalPublisher: item.originalPublisher ?? null,
    publishedAt: parseOptionalPublicationDate(item.publishedAt),
    updatedAtSource: parseOptionalPublicationDate(item.updatedAtSource),
    category: item.category ?? null,
    summary: item.summary ?? null,
    bodyText: item.bodyText ?? null,
    sourcePageUrl: item.sourcePageUrl ?? null,
    extractionMethod: item.extractionMethod ?? null,
    rawMetadata: jsonValue(item.rawMetadata),
    publicationType: item.publicationType,
    classifierVersion: item.classifierVersion ?? null,
  };
}

function recordInitialRevision(
  batchId: string,
  item: ActivePublicationItem,
  publicationId: string,
  revisionId: string,
  links: PendingPublicationLinks[],
  events: Prisma.PublicationEventOutboxCreateManyInput[],
  pointers: PendingPublicationPointers,
) {
  pointers.set(publicationId, { revisionId, updatedAt: new Date() });
  links.push({ revisionId, item });
  writePublicationEvent(
    events,
    batchId,
    publicationId,
    revisionId,
    item.revisionHash,
  );
  return result(item, "created", publicationId, revisionId);
}

export function planFreshPublicationGroups(
  items: readonly PublicationIngestionItem[],
  sources: ReadonlyMap<string, RegisteredSource>,
  state: IngestionBatchState,
) {
  if (items.length < 2) return null;

  const groups = new Map<number, ActivePublicationItem[]>();
  const seen = new Set<string>();
  let fresh: ActivePublicationItem[] = [];
  for (const [index, item] of items.entries()) {
    const source = sources.get(item.sourceId);
    const key = publicationIdentity(item);
    // Preserve the ordered path for duplicate identities and ineligible items.
    if (
      item.tombstone ||
      !source?.enabled ||
      source.discoveryOnly ||
      !sourceAllowsUrl(source, item.canonicalUrl) ||
      seen.has(key)
    ) {
      return null;
    }
    seen.add(key);
    if (!state.publications.has(key)) {
      fresh.push(item);
      continue;
    }
    if (fresh.length > 1) groups.set(index - fresh.length, fresh);
    fresh = [];
  }
  if (fresh.length > 1) groups.set(items.length - fresh.length, fresh);
  return groups;
}

export async function ingestFreshPublications(
  tx: TransactionClient,
  batchId: string,
  items: readonly ActivePublicationItem[],
  links: PendingPublicationLinks[],
  events: Prisma.PublicationEventOutboxCreateManyInput[],
  pointers: PendingPublicationPointers,
) {
  const prepared = items.map((item) => {
    validatePublicationImageSources(item.imageSources);
    return {
      key: publicationIdentity(item),
      item,
      ...initialData(item, parsePublicationDate(item.observedAt)),
    };
  });

  // Keep both write inputs in request order, but correlate returned IDs by identity.
  const publications = await tx.publication.createManyAndReturn({
    data: prepared.map(({ publication }) => publication),
    select: { id: true, sourceId: true, canonicalUrl: true },
  });
  const publicationIds = new Map(
    publications.map((row) => [publicationIdentity(row), row.id]),
  );
  const initial = prepared.map(({ item, key, revision }) => {
    const publicationId = publicationIds.get(key);
    if (!publicationId) throw new Error("Initial publication was not written");
    return { item, data: { publicationId, ...revision } };
  });
  const revisions = await tx.publicationRevision.createManyAndReturn({
    data: initial.map(({ data }) => data),
    select: { id: true, publicationId: true, revisionHash: true },
  });
  const revisionIds = new Map(
    revisions.map(({ id, publicationId, revisionHash }) => [
      revisionIdentity(publicationId, revisionHash),
      id,
    ]),
  );
  return initial.map(({ item, data: { publicationId, revisionHash } }) => {
    const revisionId = revisionIds.get(
      revisionIdentity(publicationId, revisionHash),
    );
    if (!revisionId)
      throw new Error("Initial publication revision was not written");
    return recordInitialRevision(
      batchId,
      item,
      publicationId,
      revisionId,
      links,
      events,
      pointers,
    );
  });
}

function observationWins(
  current: { observedAt: Date; revisionHash: string } | null | undefined,
  observedAt: Date,
  hash: string,
) {
  return (
    !current ||
    observedAt > current.observedAt ||
    (+observedAt === +current.observedAt && hash > current.revisionHash)
  );
}

function revisionInsert(
  item: PublicationIngestionItem,
  publicationId: string,
  observedAt: Date,
): Prisma.PublicationRevisionCreateManyInput {
  return item.tombstone
    ? {
        publicationId,
        revisionHash: item.revisionHash,
        observedAt,
        isTombstone: true,
        publicationType: "other",
      }
    : { publicationId, ...revisionData(item, observedAt) };
}

/** Reserve revision IDs in one write when there are no earlier or later
 * observations for the same publication in this batch. The caller still
 * applies receipts, object claims and events in input order. */
export async function prepareIndependentRevisions(
  tx: TransactionClient,
  items: readonly PublicationIngestionItem[],
  sources: ReadonlyMap<string, RegisteredSource>,
  state: IngestionBatchState,
) {
  if (items.length < 2 || state.publications.size < 2) return;

  const seen = new Set<string>();
  const repeated = new Set<string>();
  const identities = items.map((item) => {
    const key = publicationIdentity(item);
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
    return key;
  });
  const pending = items.flatMap((item, index) => {
    const key = identities[index];
    const publication = state.publications.get(key);
    const source = sources.get(item.sourceId);
    if (
      !publication ||
      repeated.has(key) ||
      !source?.enabled ||
      source.discoveryOnly ||
      !sourceAllowsUrl(source, item.canonicalUrl) ||
      state.revisions.has(revisionIdentity(publication.id, item.revisionHash))
    )
      return [];
    const observedAt = parsePublicationDate(item.observedAt);
    if (
      !observationWins(
        publication.currentRevision,
        observedAt,
        item.revisionHash,
      )
    )
      return [];
    return [revisionInsert(item, publication.id, observedAt)];
  });
  const inserted = new Map<string, string>();
  if (pending.length > 1) {
    const created = await tx.publicationRevision.createManyAndReturn({
      data: pending,
      select: { id: true, publicationId: true, revisionHash: true },
    });
    if (created.length !== pending.length)
      throw new Error("Not all publication revisions were written");
    for (const { id, publicationId, revisionHash } of created)
      inserted.set(revisionIdentity(publicationId, revisionHash), id);
  }
  return { inserted, repeated };
}

export async function ingestItem(
  tx: TransactionClient,
  batchId: string,
  item: PublicationIngestionBatchRequest["items"][number],
  source: RegisteredSource,
  state: IngestionBatchState,
  links: PendingPublicationLinks[],
  events: Prisma.PublicationEventOutboxCreateManyInput[],
  pointers: PendingPublicationPointers,
  revisionPolicy?: "missingOnly",
  independent?: Awaited<ReturnType<typeof prepareIndependentRevisions>>,
): Promise<PublicationIngestionItemResult> {
  if (!item.tombstone) {
    validatePublicationImageSources(item.imageSources);
  }
  if (!sourceAllowsUrl(source, item.canonicalUrl)) {
    return result(
      item,
      "rejected",
      null,
      null,
      "canonicalUrl is outside the source allowed hosts",
    );
  }

  const observedAt = parsePublicationDate(item.observedAt);
  const identity = publicationIdentity(item);
  const publication = state.publications.get(identity);

  if (item.tombstone && !publication) {
    return result(item, "unchanged", null, null);
  }

  const incomingHash = item.revisionHash;
  const currentRevision = publication?.currentRevision;
  if (
    currentRevision &&
    currentRevision.revisionHash === incomingHash &&
    currentRevision.isTombstone !== item.tombstone
  ) {
    throw new PublicationIngestionBadRequestError(
      "A revision hash cannot change between a publication and tombstone",
    );
  }
  const shouldApply = observationWins(
    currentRevision,
    observedAt,
    incomingHash,
  );

  if (!item.tombstone && !publication) {
    const data = initialData(item, observedAt);
    const created = await tx.publication.create({
      select: { id: true },
      data: data.publication,
    });
    const revision = await tx.publicationRevision.create({
      select: { id: true },
      data: { publicationId: created.id, ...data.revision },
    });
    // Preserve the initial pointer's update time while batching its write.
    const createdResult = recordInitialRevision(
      batchId,
      item,
      created.id,
      revision.id,
      links,
      events,
      pointers,
    );
    const remembered = rememberRevision(
      state,
      created.id,
      revision.id,
      item,
      observedAt,
    );
    state.publications.set(identity, {
      id: created.id,
      lastSeenAt: observedAt,
      currentRevision: remembered,
    });
    return createdResult;
  }

  if (!publication) {
    return result(item, "rejected", null, null, "invalid item");
  }

  const existingRevision = state.revisions.get(
    revisionIdentity(publication.id, incomingHash),
  );
  if (
    existingRevision &&
    existingRevision.semantics !== incomingRevisionSemanticsKey(item)
  ) {
    throw new PublicationIngestionBadRequestError(
      "A revision hash cannot change its stored publication semantics",
    );
  }

  if (revisionPolicy === "missingOnly" || !shouldApply) {
    const unchanged = result(
      item,
      "unchanged",
      publication.id,
      currentRevision?.id ?? null,
    );
    // A redelivery with a new batchId re-registers the item's object claims
    // so the object plan endpoint accepts this batch, and surfaces claims
    // whose bytes were never uploaded (e.g. an earlier batch crashed between
    // claiming and uploading).
    if (!item.tombstone && existingRevision) {
      links.push({ revisionId: existingRevision.id, item, unchanged });
    }
    return unchanged;
  }

  const insertedId = independent?.inserted.get(
    revisionIdentity(publication.id, incomingHash),
  );
  const revisionId =
    existingRevision?.id ??
    insertedId ??
    (
      await tx.publicationRevision.create({
        select: { id: true },
        data: revisionInsert(item, publication.id, observedAt),
      })
    ).id;

  const remembered =
    existingRevision ??
    rememberRevision(state, publication.id, revisionId, item, observedAt);

  if (
    existingRevision &&
    existingRevision.observedAt.getTime() > observedAt.getTime()
  ) {
    const unchanged = result(
      item,
      "unchanged",
      publication.id,
      existingRevision.id,
    );
    if (!item.tombstone) {
      links.push({ revisionId: existingRevision.id, item, unchanged });
    }
    return unchanged;
  }

  const deferPointer =
    insertedId ||
    (existingRevision && independent && !independent.repeated.has(identity));
  let observedAgainAt: Date | undefined;
  if (existingRevision && observedAt > existingRevision.observedAt) {
    if (deferPointer) observedAgainAt = observedAt;
    else
      await tx.publicationRevision.update({
        select: { id: true },
        where: { id: existingRevision.id },
        data: { observedAt },
      });
    existingRevision.observedAt = observedAt;
  }

  if (deferPointer) {
    pointers.set(publication.id, {
      revisionId,
      updatedAt: new Date(),
      observedAgainAt,
    });
  } else {
    // A later applied item supersedes a pointer queued by initial creation.
    pointers.delete(publication.id);
    await tx.publication.update({
      select: { id: true },
      where: { id: publication.id },
      data: {
        currentRevisionId: revisionId,
        lastSeenAt: maxDate(publication.lastSeenAt, observedAt),
        deletedAt: item.tombstone ? observedAt : null,
        ...(item.tombstone
          ? {}
          : {
              title: item.title,
              publishedAt: parseOptionalPublicationDate(item.publishedAt),
              summary: item.summary ?? null,
              publicationType: item.publicationType,
            }),
      },
    });
  }
  publication.currentRevision = remembered;
  publication.lastSeenAt = maxDate(publication.lastSeenAt, observedAt);
  if (!item.tombstone) links.push({ revisionId, item });
  writePublicationEvent(
    events,
    batchId,
    publication.id,
    revisionId,
    incomingHash,
  );
  return result(item, "updated", publication.id, revisionId);
}

function writePublicationEvent(
  events: Prisma.PublicationEventOutboxCreateManyInput[],
  batchId: string,
  publicationId: string,
  revisionId: string,
  revisionHash: string,
) {
  const eventId = `publication.revision:${publicationId}:${revisionHash}`;
  events.push({
    eventId,
    eventType: "publication.revision.accepted",
    aggregateType: "publication",
    aggregateId: publicationId,
    payload: {
      batchId,
      publicationId,
      revisionId,
      revisionHash,
    },
  });
}
