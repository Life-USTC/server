import type { Prisma } from "@/generated/prisma/client";
import { profileContributionDays } from "@/generated/prisma/sql/profileContributionDays";
import {
  addCampusDays,
  campusDateKeyRange,
  campusWeekStartKey,
  requireCampusDateKeyForValue,
} from "@/lib/time/campus-date";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";

export type ContributionCell = {
  date: string;
  count: number;
};

type ContributionPrisma = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "$queryRawTyped"
>;

export async function loadUserProfileContributionDays(
  prisma: ContributionPrisma,
  userId: string,
  startAt: Date,
) {
  const rows = await prisma.$queryRawTyped(
    profileContributionDays(userId, startAt),
  );

  return rows.map(({ count, date }) => {
    if (date === null || count === null)
      throw new Error("Incomplete contribution day");
    return { count: Number(count), date };
  });
}

export async function loadPublicProfileUploadCount(
  prisma: ContributionPrisma,
  userId: string,
  since: Date,
) {
  const [row] = await prisma.$queryRaw<{ totalUploads: bigint }[]>`
    SELECT "totalUploads"
    FROM public.get_public_profile_upload_stats(${userId}, ${since})
  `;

  return Number(row?.totalUploads ?? 0n);
}

export async function buildUserProfileContributions(
  prisma: ContributionPrisma,
  userId: string,
  referenceNow: Date = new Date(),
) {
  const today = shanghaiDayjs(referenceNow).startOf("day");
  const startDate = today.subtract(364, "day").startOf("day");
  const contributionDays = await loadUserProfileContributionDays(
    prisma,
    userId,
    startDate.toDate(),
  );
  const startDateKey = requireCampusDateKeyForValue(startDate.toDate());
  const todayKey = requireCampusDateKeyForValue(today.toDate());
  const contributionMap = new Map(
    contributionDays
      .filter(({ date }) => date >= startDateKey && date <= todayKey)
      .map(({ count, date }) => [date, count]),
  );
  // Contribution heatmaps retain their Sunday-first row labels.
  const gridStartKey = campusWeekStartKey(startDateKey, 0);
  const gridEndKey = addCampusDays(campusWeekStartKey(todayKey, 0), 6);
  const days: ContributionCell[] = campusDateKeyRange(
    gridStartKey,
    gridEndKey,
  ).map((key) => ({ date: key, count: contributionMap.get(key) ?? 0 }));
  const weeks: ContributionCell[][] = [];
  for (let index = 0; index < days.length; index += 7) {
    weeks.push(days.slice(index, index + 7));
  }

  const totalContributions = Array.from(contributionMap.values()).reduce(
    (sum, count) => sum + count,
    0,
  );

  return { totalContributions, weeks };
}
