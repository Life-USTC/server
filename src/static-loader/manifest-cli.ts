import { completeImportCli } from "./import-cli";
import { runManifestImport } from "./manifest-import";
import { createPrismaClient } from "./prisma";
import { parseBooleanSetting } from "./validation";

const manifestUrl = process.env.STATIC_SNAPSHOT_MANIFEST_URL?.trim();
if (!manifestUrl) throw new Error("STATIC_SNAPSHOT_MANIFEST_URL is required");
const dryRun = parseBooleanSetting(
  "STATIC_LOADER_DRY_RUN",
  process.env.STATIC_LOADER_DRY_RUN,
  false,
);
const prisma = createPrismaClient();
await completeImportCli(
  prisma,
  runManifestImport({
    prisma,
    manifestUrl,
    cacheDir:
      process.env.STATIC_SNAPSHOT_CACHE_DIR?.trim() || ".static-snapshots",
    dryRun,
  }),
);
