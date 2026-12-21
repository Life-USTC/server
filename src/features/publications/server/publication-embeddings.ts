import { publicSearchTerms } from "@/features/search/lib/public-search";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPublicationVectorBindings } from "@/lib/ports/runtime";

type Bindings = NonNullable<ReturnType<typeof getPublicationVectorBindings>>;
const batchSize = 32;

async function embed({ ai }: Bindings, text: string[]) {
  const { data } = await ai.run("@cf/baai/bge-m3", { text });
  if (
    data?.length !== text.length ||
    data.some((row) => row.length !== 1024 || !row.every(Number.isFinite))
  )
    throw new Error("Unexpected publication embedding shape");
  return data;
}

// The immutable revision ID makes replays after a failed checkpoint safe.
// Keep the network requests outside of any database transaction.
export async function indexPublicationEmbeddings(db: PrismaClient) {
  const bindings = getPublicationVectorBindings();
  if (!bindings) return;
  const end = Date.now() + 90_000;
  let processed = 0;
  for (let batch = 0; batch < 64 && Date.now() < end; batch++) {
    const rows = await db.$queryRaw<{ id: string; text: string }[]>`
      SELECT cr.id, concat_ws(E'\\n', left(p.title, 160),
        left(coalesce(nullif(trim(cr."bodyText"), ''), p.summary), 320)) AS text
      FROM "PublicationAnalysis" a
      JOIN "Publication" p ON p."currentRevisionId"=a."revisionId"
      JOIN "PublicationRevision" cr ON cr.id=a."revisionId"
      WHERE a."embeddingVersion" IS NULL AND p."deletedAt" IS NULL
        AND p."publicationType" IN ('news','notice')
        AND NOT cr."isTombstone" AND cr."publicationType" IN ('news','notice')
        AND (nullif(trim(p.title),'') IS NOT NULL OR nullif(trim(p.summary),'') IS NOT NULL
          OR nullif(trim(cr."bodyText"),'') IS NOT NULL)
      ORDER BY a."revisionId" DESC LIMIT ${batchSize}`;
    if (!rows.length) break;
    const vectors = await embed(
      bindings,
      rows.map((row) => row.text),
    );
    const result = await bindings.index.upsert(
      rows.map(({ id }, i) => ({ id, values: vectors[i] })),
    );
    if (!result.mutationId)
      throw new Error("Missing publication vector mutation ID");
    const saved = await db.publicationAnalysis.updateMany({
      where: {
        revisionId: { in: rows.map((row) => row.id) },
        embeddingVersion: null,
      },
      data: { embeddingVersion: 1 },
    });
    processed += saved.count;
    if (rows.length < batchSize) break;
  }
  return { processed };
}

export type RelatedRevision = { id: string; position: number; weight: number };

async function nearest(bindings: Bindings, text: string) {
  const [vector] = await embed(bindings, [text]);
  // Vectorize uses high-precision scores when values are requested.
  // Approximate scores can drop a relevant match below the cutoff.
  const { matches } = await bindings.index.query(vector, {
    topK: 50,
    returnValues: true,
  });
  // Fade in the vector-only contribution over the first 0.1 above the
  // cutoff so recent weak neighbors cannot crowd out stronger matches.
  const cutoff = 0.55;
  const related: RelatedRevision[] = [];
  for (const [index, { id, score }] of matches.entries()) {
    if (score >= cutoff)
      related.push({
        id,
        position: index + 1,
        weight: 0.8 * Math.min(1, (score - cutoff) / 0.1),
      });
  }
  return related;
}

// Never send URLs, identifiers, patterns or exclusions to inference.
export function relatedRevisions(query: string) {
  const bindings = getPublicationVectorBindings();
  if (
    !bindings ||
    query.length < 2 ||
    query.length > 100 ||
    !publicSearchTerms(query).length ||
    !/^[\p{Script=Han}\s，、？?]+$/u.test(query) ||
    /不|排除|除了|明天|后天|下周/u.test(query)
  )
    return;
  return lookup(bindings, query);
}

async function lookup(bindings: Bindings, query: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      nearest(bindings, query),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), 4000);
      }),
    ]);
  } catch {
    return;
  } finally {
    clearTimeout(timer);
  }
}
