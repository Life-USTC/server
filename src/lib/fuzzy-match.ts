export function prepareFuzzyValue(value: string) {
  const normalized = value.toUpperCase().replace(/\s+/g, "");
  const tokens = normalized.match(/[A-Z]+\d*|\d+/g) ?? [];
  return {
    value,
    normalized,
    tokens: tokens.filter((token) => token.length >= 4),
  };
}

type FuzzyValue = ReturnType<typeof prepareFuzzyValue>;

export function extractCodePrefixes({ normalized }: FuzzyValue): string[] {
  const chunks = normalized.match(/[A-Z0-9]{3,}/g) ?? [];
  const significant = chunks.filter(
    (chunk) => chunk.length >= 4 || /\d/.test(chunk),
  );
  return [
    ...new Set(
      (significant.length ? significant : chunks).map((chunk) =>
        chunk.slice(0, 6),
      ),
    ),
  ].slice(0, 6);
}

function levenshteinDistance(left: string, right: string) {
  // Common leading and trailing characters contribute no edits.
  let start = 0;
  let leftEnd = left.length;
  let rightEnd = right.length;
  while (start < leftEnd && start < rightEnd && left[start] === right[start]) {
    start += 1;
  }
  while (
    leftEnd > start &&
    rightEnd > start &&
    left[leftEnd - 1] === right[rightEnd - 1]
  ) {
    leftEnd -= 1;
    rightEnd -= 1;
  }
  if (leftEnd === start || rightEnd === start)
    return Math.abs(leftEnd - rightEnd);

  // Keep the previous row in place, saving only its diagonal before overwriting.
  const width = rightEnd - start;
  const row = Array.from({ length: width + 1 }, (_, index) => index);
  for (let i = start; i < leftEnd; i += 1) {
    let diagonal = row[0];
    row[0] += 1;
    for (let j = 1; j <= width; j += 1) {
      const above = row[j];
      row[j] = Math.min(
        above + 1,
        row[j - 1] + 1,
        diagonal + (left[i] === right[start + j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return row[width];
}

function score(query: FuzzyValue, candidate: FuzzyValue) {
  const left = query.normalized;
  const right = candidate.normalized;
  if (!right) return Number.NEGATIVE_INFINITY;

  let overlap = 0;
  for (const token of query.tokens) {
    if (candidate.tokens.includes(token)) overlap += 1;
  }
  if (query.tokens.length && !overlap) return Number.NEGATIVE_INFINITY;

  const similarity =
    1 - levenshteinDistance(left, right) / Math.max(left.length, right.length);
  const prefixBonus = right.startsWith(left) ? 0.2 : 0;
  const containsBonus = right.includes(left) ? 0.1 : 0;
  return (
    similarity + prefixBonus + containsBonus + Math.min(0.3, overlap * 0.15)
  );
}

export function findClosestMatches(
  query: FuzzyValue,
  candidates: Iterable<FuzzyValue>,
  minimumScore: number,
) {
  if (!query.normalized) return [];

  const matches: { value: string; score: number }[] = [];
  for (const candidate of candidates) {
    if (candidate.normalized === query.normalized) continue;
    const candidateScore = score(query, candidate);
    if (candidateScore >= minimumScore) {
      matches.push({ value: candidate.value, score: candidateScore });
    }
  }
  return matches
    .sort((a, b) =>
      a.score === b.score ? a.value.localeCompare(b.value) : b.score - a.score,
    )
    .slice(0, 3)
    .map(({ value }) => value);
}
