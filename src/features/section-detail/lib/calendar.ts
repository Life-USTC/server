export type SectionCalendarEvent = {
  id: string;
  kind: "class" | "exam";
  date: string | Date | null;
  dateKey: string | null;
  title: string;
  examTypeLabel?: string;
  meta: string;
  roomCodes?: string[];
  teachers?: Array<{ id: number | string; name: string }>;
  badges: string[];
  details: Array<{ label: string; value: string }>;
  sortValue: number;
  endTime?: number | null;
};

export function calendarDetail(
  label: string,
  value: string | number | null | undefined,
  notAvailable: string,
) {
  if (value === null || value === undefined) return [];
  const text = String(value).trim();
  if (!text || text === notAvailable) return [];
  return [{ label, value: text }];
}
