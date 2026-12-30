import "dotenv/config";
import { defineConfig } from "@prisma/prisma7/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  typedSql: { path: "prisma/sql" },
  migrations: {
    path: "prisma/migrations",
    seed: "sh prisma/seed.sh",
  },
  datasource: {
    // Generation is offline; commands that connect still require DATABASE_URL.
    url: process.env.DATABASE_URL,
  },
});
