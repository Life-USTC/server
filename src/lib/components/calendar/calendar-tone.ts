import type { CalendarTone } from "./types";

const colors: Record<CalendarTone, string> = {
  primary: "var(--primary-text)",
  info: "var(--info)",
  success: "var(--success)",
  warning: "var(--warning)",
  error: "var(--destructive)",
  neutral: "var(--muted-foreground)",
};

export function calendarColor(tone: CalendarTone = "primary") {
  return colors[tone];
}
