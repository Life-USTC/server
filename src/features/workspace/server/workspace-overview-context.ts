import { listSemesterOptions } from "@/features/catalog/server/academic-metadata-read-model";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { prisma as basePrisma, getPrisma } from "@/lib/db/prisma";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { resolveOverviewSemesterContext } from "./workspace-overview-semesters";
import type { OverviewDataOptions } from "./workspace-overview-types";

export async function resolveWorkspaceOverviewContext(
  userId: string,
  options: OverviewDataOptions,
) {
  const locale = options.locale ?? DEFAULT_LOCALE;
  const localizedPrisma = getPrisma(locale);
  const referenceNow = options.referenceNow
    ? shanghaiDayjs(options.referenceNow)
    : shanghaiDayjs();
  const referenceDate = referenceNow.toDate();

  const [semesters, user] = await Promise.all([
    options.semesters
      ? Promise.resolve(Array.from(options.semesters))
      : listSemesterOptions(),
    options.user
      ? Promise.resolve(options.user)
      : basePrisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            name: true,
            username: true,
          },
        }),
  ]);

  return {
    locale,
    localizedPrisma,
    referenceDate,
    referenceNow,
    semesters,
    user,
    semesterContext: resolveOverviewSemesterContext({
      calendarSemesterId: options.calendarSemesterId,
      referenceDate,
      referenceNow,
      semesters,
    }),
  };
}
