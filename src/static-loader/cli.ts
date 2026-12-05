import { runImport } from "./import";
import { completeImportCli } from "./import-cli";
import { createPrismaClient } from "./prisma";
import { sha256File } from "./snapshot-hash";
import { parseBooleanSetting } from "./validation";

const snapshotPath = process.env.STATIC_SNAPSHOT_PATH;
if (!snapshotPath) throw new Error("STATIC_SNAPSHOT_PATH is required");
const dryRun = parseBooleanSetting(
  "STATIC_LOADER_DRY_RUN",
  process.env.STATIC_LOADER_DRY_RUN,
  false,
);
const snapshotSha256 = await sha256File(snapshotPath);
const prisma = createPrismaClient();
await completeImportCli(
  prisma,
  runImport(prisma, { snapshotPath, snapshotSha256, dryRun }),
);
