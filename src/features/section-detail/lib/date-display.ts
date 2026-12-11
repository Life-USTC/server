export {
  formatCampusDate as formatDate,
  formatCampusDateTime as formatDateTime,
  toCampusDateKey as dateKey,
} from "@/lib/time/campus-date";
export { formatTime } from "@/shared/lib/clock-time-format";

export function timeSort(value: number | null | undefined) {
  return value ?? Number.MAX_SAFE_INTEGER;
}
