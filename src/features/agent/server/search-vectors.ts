import {
  embedTexts,
  getAgentVectorBindings,
  nearestVectors,
} from "@/lib/ports/runtime";

type Kind = "event" | "item" | "activity";
export type Neighbor = { id: string; score: number };

export function agentVectorsAvailable() {
  return Boolean(getAgentVectorBindings());
}

export async function upsertAgentVectors(
  kind: Kind,
  rows: { id: string; text: string }[],
) {
  if (!rows.length) return;
  const bindings = getAgentVectorBindings();
  if (!bindings) throw Error("Missing agent vector binding");
  const vectors = await embedTexts(
    bindings,
    rows.map((r) => r.text),
  );
  const result = await bindings.index.upsert(
    rows.map(({ id }, i) => ({ id, namespace: kind, values: vectors[i] })),
  );
  if (!result.mutationId) throw Error("Missing agent vector mutation ID");
}

// Use precise cosine scores. A missing binding, timeout, or failed lookup
// must leave the concurrent lexical search available.
export async function agentNeighborhoods(
  kinds: readonly Kind[],
  query: string,
): Promise<Map<Kind, Neighbor[]>> {
  const empty = new Map<Kind, Neighbor[]>();
  const bindings = getAgentVectorBindings();
  const text = query.trim().normalize("NFKC");
  if (
    !bindings ||
    text.length < 2 ||
    text.length > 80 ||
    !/^[\p{L}\p{M}\p{N} ,，、？?·-]+$/u.test(text) ||
    !/\p{L}/u.test(text) ||
    /\d{7,}|[a-z0-9]{24,}/iu.test(text)
  )
    return empty;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  const neighborhoods = new Map<Kind, Neighbor[]>();
  const lookup = async () => {
    const [vector] = await embedTexts(bindings, [text]);
    if (expired) return empty;
    await Promise.all(
      kinds.map(async (kind) => {
        try {
          neighborhoods.set(kind, await nearestVectors(bindings, vector, kind));
        } catch {
          // Keep successful namespaces when another namespace fails.
        }
      }),
    );
    return neighborhoods;
  };
  try {
    return await Promise.race([
      lookup(),
      new Promise<Map<Kind, Neighbor[]>>((resolve) => {
        timer = setTimeout(() => {
          expired = true;
          resolve(new Map(neighborhoods));
        }, 4000);
      }),
    ]);
  } catch {
    return empty;
  } finally {
    clearTimeout(timer);
  }
}

export async function agentNeighbors(kind: Kind, query: string) {
  return (await agentNeighborhoods([kind], query)).get(kind) ?? [];
}
