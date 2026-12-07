import { DurableObject } from "cloudflare:workers";
import {
  type CatalogGeneration,
  isCatalogGeneration,
} from "../cache/catalog-generation-protocol";
import { randomUUID } from "../crypto/web-crypto";

/** Authority and replicas are separate objects in the same namespace. */
export class CatalogGenerationObject extends DurableObject {
  read(): CatalogGeneration | null {
    return this.ctx.storage.kv.get<CatalogGeneration>("generation") ?? null;
  }

  reserve(): CatalogGeneration {
    const serial = (this.ctx.storage.kv.get<number>("serial") ?? 0) + 1;
    const record = { serial, token: randomUUID() };
    if (!isCatalogGeneration(record))
      throw new Error("Invalid catalog generation");
    this.ctx.storage.kv.put("serial", serial);
    return record;
  }

  apply(record: CatalogGeneration): CatalogGeneration {
    if (!isCatalogGeneration(record))
      throw new Error("Invalid catalog generation");
    const current = this.read();
    if (current && current.serial >= record.serial) return current;
    this.ctx.storage.kv.put("generation", record);
    return record;
  }
}
