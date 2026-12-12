import { DurableObject } from "cloudflare:workers";
import {
  CATALOG_GENERATION_REPLICAS,
  type CatalogGeneration,
  type CatalogGenerationNamespace,
  isCatalogGeneration,
} from "../cache/catalog-generation-protocol";
import { randomUUID } from "../crypto/web-crypto";

const FIRST_RETRY_DELAY_MS = 20_000;
const RETRY_INTERVAL_MS = 60_000;

/** Authority and replicas are separate objects in the same namespace. */
export class CatalogGenerationObject extends DurableObject<{
  CATALOG_GENERATIONS: CatalogGenerationNamespace;
}> {
  read(): CatalogGeneration | null {
    return this.ctx.storage.kv.get<CatalogGeneration>("generation") ?? null;
  }

  async publish(): Promise<CatalogGeneration> {
    const storage = this.ctx.storage;
    const record = await storage.transaction(async () => {
      const serial = (storage.kv.get<number>("serial") ?? 0) + 1;
      const next = { serial, token: randomUUID() };
      if (!isCatalogGeneration(next))
        throw new Error("Invalid catalog generation");
      storage.kv.put("serial", serial);
      storage.kv.put("pending", next);
      if ((await storage.getAlarm()) === null) {
        await storage.setAlarm(Date.now() + FIRST_RETRY_DELAY_MS);
      }
      return next;
    });
    await this.#replicate(record);
    return record;
  }

  async alarm(): Promise<void> {
    const storage = this.ctx.storage;
    const pending = storage.kv.get<CatalogGeneration>("pending");
    if (!pending) return;
    // Schedule the next attempt before making RPCs so a reset leaves a retry.
    await storage.setAlarm(Date.now() + RETRY_INTERVAL_MS);
    try {
      await this.#replicate(pending);
    } catch (error) {
      console.error("Catalog generation replication will retry", error);
    }
  }

  async #replicate(record: CatalogGeneration) {
    const results = await Promise.all(
      CATALOG_GENERATION_REPLICAS.map(({ name, locationHint }) =>
        this.env.CATALOG_GENERATIONS.getByName(name, { locationHint }).apply(
          record,
        ),
      ),
    );
    if (
      !results.every(
        (applied) =>
          isCatalogGeneration(applied) &&
          (applied.serial > record.serial ||
            (applied.serial === record.serial &&
              applied.token === record.token)),
      )
    ) {
      throw new Error("Catalog generation publication was not acknowledged");
    }
    const kv = this.ctx.storage.kv;
    if (kv.get<CatalogGeneration>("pending")?.serial === record.serial) {
      kv.delete("pending");
    }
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
