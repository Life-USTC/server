export type CatalogGeneration = {
  serial: number;
  token: string;
};

export const CATALOG_GENERATION_AUTHORITY = {
  name: "authority",
  locationHint: "apac",
} as const;

export const CATALOG_GENERATION_REPLICAS = [
  { name: "replica:tokyo", locationHint: "apac" },
  { name: "replica:east", locationHint: "enam" },
] as const;

export type CatalogGenerationReplica =
  (typeof CATALOG_GENERATION_REPLICAS)[number];

export type CatalogGenerationReplicaName = CatalogGenerationReplica["name"];

export function isCatalogGenerationReplicaName(
  value: unknown,
): value is CatalogGenerationReplicaName {
  return CATALOG_GENERATION_REPLICAS.some(({ name }) => name === value);
}

export type CatalogGenerationNamespace = {
  getByName(
    name: string,
    options: { locationHint: "apac" | "enam" },
  ): {
    read(): Promise<CatalogGeneration | null>;
    publish(): Promise<CatalogGeneration>;
    apply(record: CatalogGeneration): Promise<CatalogGeneration>;
  };
};

export function isCatalogGenerationToken(token: unknown): token is string {
  return (
    typeof token === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(token)
  );
}

export function isCatalogGeneration(
  value: unknown,
): value is CatalogGeneration {
  if (!value || typeof value !== "object") return false;
  const { serial, token } = value as Partial<CatalogGeneration>;
  return (
    typeof serial === "number" &&
    Number.isSafeInteger(serial) &&
    serial > 0 &&
    isCatalogGenerationToken(token)
  );
}
