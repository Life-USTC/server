import type { getPublicationVectorBindings } from "./cloudflare-runtime";

type Bindings = NonNullable<ReturnType<typeof getPublicationVectorBindings>>;

export async function embedTexts({ ai }: Bindings, text: string[]) {
  const { data } = await ai.run("@cf/baai/bge-m3", { text });
  if (
    data?.length !== text.length ||
    data.some((row) => row.length !== 1024 || !row.every(Number.isFinite))
  )
    throw new Error("Unexpected embedding shape");
  return data;
}

// Vectorize uses high-precision scores when values are requested.
// Approximate scores can drop a relevant match below the cutoff.
export async function nearestVectors(
  bindings: Bindings,
  vector: number[],
  namespace?: string,
) {
  const { matches } = await bindings.index.query(vector, {
    ...(namespace && { namespace }),
    topK: 50,
    returnValues: true,
  });
  return matches
    .filter(({ score }) => Number.isFinite(score))
    .map(({ id, score }) => ({ id, score }));
}
