import catalog from "@/features/campus-map/data/search.json";

const segmenter = new Intl.Segmenter("zh", { granularity: "word" });

// Only explicit campus names constrain retrieval. Short names without
// a campus suffix can also be part of a subject or street name.
export function campusNames(query: string) {
  return Object.values(catalog.campuses)
    .filter((names) =>
      names.some((name) => name.endsWith("区") && query.includes(name)),
    )
    .flat();
}

// Keep adjacent single characters together, particularly for unknown names.
export function searchWords(query: string) {
  const words = new Set<string>();
  let fragment = "";
  function flush() {
    if (fragment) words.add(fragment);
    fragment = "";
  }
  for (const { segment, isWordLike } of segmenter.segment(
    query.normalize("NFKC").toLowerCase(),
  )) {
    if (isWordLike && /^\p{Script=Han}$/u.test(segment)) {
      fragment += segment;
      continue;
    }
    flush();
    if (isWordLike) words.add(segment);
  }
  flush();
  // Overlong queries retain phrase and semantic search, never a partial AND.
  return words.size > 8 ? [] : [...words];
}
