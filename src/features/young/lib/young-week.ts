import {
  addCampusDays,
  campusWeekStartKey,
  requireCampusDateKeyForValue,
} from "@/lib/time/campus-date";
import { startOfShanghaiDay } from "@/lib/time/shanghai-format";

export function youngWeekRange(now: Date) {
  const key = campusWeekStartKey(requireCampusDateKeyForValue(now));
  return {
    gte: startOfShanghaiDay(key),
    lt: startOfShanghaiDay(addCampusDays(key, 7)),
  };
}
