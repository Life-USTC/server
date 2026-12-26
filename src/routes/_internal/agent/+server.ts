import { getOptionalTrimmedEnv } from "@/app-env";
import { campusData } from "@/features/agent/server/data";
import { handleAgent } from "@/features/agent/server/handler";
import { prisma } from "@/lib/db/prisma";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = ({ request }) =>
  handleAgent(
    request,
    campusData,
    getOptionalTrimmedEnv("CAMPUS_AGENT_SECRET"),
    getOptionalTrimmedEnv("DEEPSEEK_API_KEY"),
    prisma,
  );
