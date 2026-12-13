import { hash } from "node:crypto";
import type {
  PublicationIngestionBatchRequest,
  PublicationObjectManifest,
} from "@/lib/api/schemas/request-publication-ingestion-schemas";
import {
  PUBLICATION_INGESTION_PRINCIPAL_KEY,
  type PublicationIngestionServicePrincipal,
} from "@/lib/auth/service-principal";

// Order object keys without copying the entire batch. Arrays keep their order.
export function canonicalPublicationJson(input: object) {
  return JSON.stringify(input, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.entries(value).sort(([left], [right]) =>
        left.localeCompare(right),
      ),
    );
  });
}

/** Hash the exact UTF-8 text, before any URL parsing or normalization. */
export function publicationTextHash(value: string) {
  return hash("sha256", value, "hex");
}

export function publicationIngestionPayloadDigest(
  payload: PublicationIngestionBatchRequest,
) {
  return publicationTextHash(canonicalPublicationJson(payload));
}

export function publicationPrincipalKey(
  _principal: PublicationIngestionServicePrincipal,
) {
  return PUBLICATION_INGESTION_PRINCIPAL_KEY;
}

export function publicationObjectKey(
  kind: PublicationObjectManifest["kind"],
  sha256: string,
) {
  return `publications/${kind}/sha256/${sha256.slice(0, 2)}/${sha256}`;
}
