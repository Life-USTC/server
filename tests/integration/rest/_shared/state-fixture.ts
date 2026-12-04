import { getCookies } from "better-auth/cookies";
import { test as base } from "../../../e2e/utils/owned-worker";
import { createCatalogContractFixture } from "../../../shared/catalog-contract-fixture";
import type { TestPrismaClient } from "../../../shared/prisma";
import { createParityTokenSigner } from "../protocol-contracts/_parity-auth";

const secret = "e2e-dev-secret-not-for-production";
export type StateFixtures = {
  rest: { db: TestPrismaClient; origin: string };
  auth: { authCookies: ReturnType<typeof getCookies>; secret: string };
  signAccessToken: Awaited<ReturnType<typeof createParityTokenSigner>>;
};

export const test = base.extend<StateFixtures>({
  workerBindings: { E2E_DEBUG_AUTH: "0" },
  rest: async ({ isolatedWorker, run }, use) => {
    await run(() =>
      createCatalogContractFixture(isolatedWorker.database.owner),
    );
    await use({
      db: isolatedWorker.database.owner,
      origin: isolatedWorker.origin,
    });
  },
  auth: async ({ isolatedWorker }, use) => {
    await use({
      authCookies: getCookies({ baseURL: isolatedWorker.origin }),
      secret,
    });
  },
  signAccessToken: async ({ isolatedWorker }, use) => {
    await use(await createParityTokenSigner(isolatedWorker));
  },
});
