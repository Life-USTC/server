import type { Prisma } from "@/generated/prisma/client";

export type BusImportWritePrisma = Pick<
  Prisma.TransactionClient,
  "busCampus" | "busRoute" | "busRouteStop" | "busScheduleVersion" | "busTrip"
>;
