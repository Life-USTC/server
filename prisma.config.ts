import {
  defineConfig as definePostgresConfig,
  postgres16,
  postgresDriver,
  prisma7Schema,
} from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

// This config supports live-schema inspection. The Prisma 7 config still owns
// migration and drift checks, including indexes this client cannot represent.
export default definePrismaConfig({
  orm: definePostgresConfig({
    contract: prisma7Schema("prisma/schema.prisma", {
      requiredCapabilities: [...postgres16, ...postgresDriver],
    }),
  }),
});
