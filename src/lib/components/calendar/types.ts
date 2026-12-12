export type CalendarTone =
  | "primary"
  | "warning"
  | "success"
  | "info"
  | "error"
  | "neutral";

export type CalendarGridEvent = {
  badge?: string;
  done?: boolean;
  href?: string;
  label: string;
  title?: string;
  typeLabel?: string;
  tooltip?: string;
  /** Untruncated third-line body for hover; falls back to detail. */
  tooltipDetail?: string;
  meta?: string;
  detail?: string;
  tone?: CalendarTone;
};

export type CalendarGridDay = {
  moreHref?: string;
  key: string;
  label: string;
  sublabel?: string;
  isToday?: boolean;
  isMuted?: boolean;
  events: CalendarGridEvent[];
};

export type CalendarGridWeek = {
  label?: string;
  days: CalendarGridDay[];
};

export type CalendarAgendaEvent = Pick<
  CalendarGridEvent,
  "badge" | "done" | "label" | "meta" | "detail"
> & {
  href: string;
  title: string;
};

export type CalendarAgendaDay = {
  dateLabel: string;
  events: CalendarAgendaEvent[];
  isToday: boolean;
  key: string;
  weekdayLabel: string;
};
