import { getOptionalTrimmedEnv } from "@/app-env";
import { prisma } from "@/lib/db/prisma";

export function qqConfig() {
  return {
    db: prisma,
    key: getOptionalTrimmedEnv("DEEPSEEK_API_KEY"),
    secret: getOptionalTrimmedEnv("QQ_AGENT_SECRET"),
    campusSecret: getOptionalTrimmedEnv("CAMPUS_AGENT_SECRET"),
  };
}
