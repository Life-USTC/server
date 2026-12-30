import { prisma } from "@/lib/db/prisma";
import {
  extractCodePrefixes,
  findClosestMatches,
  prepareFuzzyValue,
} from "@/lib/fuzzy-match";
import { ilike } from "@/lib/query-filter-helpers";

export async function buildSectionCodeSuggestions({
  semesterId,
  unmatchedCodes,
}: {
  semesterId: number;
  unmatchedCodes: string[];
}) {
  const queries = [...new Set(unmatchedCodes)].map((code) => {
    const query = prepareFuzzyValue(code);
    return { query, prefixes: extractCodePrefixes(query) };
  });
  const batchedPrefixes = [
    ...new Set(queries.flatMap(({ prefixes }) => prefixes)),
  ].slice(0, 40);
  if (!batchedPrefixes.length) return {};

  const rows = await prisma.section.findMany({
    where: {
      semesterId,
      retiredAt: null,
      OR: batchedPrefixes.map((prefix) => ({ code: ilike(prefix) })),
    },
    select: { code: true },
    orderBy: [{ code: "asc" }],
    take: 1500,
  });
  const semesterCodes = [...new Set(rows.map(({ code }) => code))].map(
    prepareFuzzyValue,
  );
  const prefixMatches = new Map(
    batchedPrefixes.map((prefix) => [
      prefix,
      semesterCodes.filter(({ normalized }) => normalized.includes(prefix)),
    ]),
  );

  const entries: [string, string[]][] = [];
  for (const { query, prefixes } of queries) {
    const candidates = new Set(
      prefixes.flatMap((prefix) => prefixMatches.get(prefix) ?? []),
    );
    const matches = findClosestMatches(query, candidates, 0.55);
    if (matches.length) entries.push([query.value, matches]);
  }
  return Object.fromEntries(entries);
}
