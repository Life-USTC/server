import { publicationQuery } from "@/features/publications/lib/publication-query";
import {
  publicSearchTerms,
  searchQuestionText,
} from "@/features/search/lib/public-search";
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

async function nearest(bindings: Bindings, text: string) {
  const [vector] = await embed(bindings, [text]);
  // Vectorize uses high-precision scores when values are requested.
  // Approximate scores can drop a relevant match below the cutoff.
  const { matches } = await bindings.index.query(vector, {
    topK: 50,
    returnValues: true,
  });
  return matches.filter((m) => m.score >= 0.55).map((m) => m.id);
}

// Only expand otherwise unanswered, unstructured questions. Never turn a
// structured search, URL, date, pattern or exclusion into a fuzzy query.
export async function relatedRevisions(query?: string) {
  const bindings = getPublicationVectorBindings();
  if (
    !bindings ||
    !query ||
    query.length > 100 ||
    !publicSearchTerms(query).length
  )
    return;
  const text = searchQuestionText(query);
  if (
    !/^\p{Script=Han}{5,}$/u.test(text) ||
    !/怎么|如何|何时|什么时候|哪里|哪儿|在哪|几时|几点|有没有|能否|哪些|什么/u.test(
      text,
    ) ||
    /不|别|排除|除了|今年|去年|本周|上周|下周|本月|上月|今天|昨天|明天|最近|通知|新闻/u.test(
      text,
    )
  )
    return;
  if (publicationQuery(text)) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      nearest(bindings, text),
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
