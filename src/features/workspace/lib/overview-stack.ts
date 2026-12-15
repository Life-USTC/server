import type {
  WorkspaceAgendaDay,
  WorkspaceDatedItem,
} from "./workspace-agenda";

export function buildOverviewStack(input: {
  days: WorkspaceAgendaDay[];
  overdue: WorkspaceDatedItem[];
  focusKey?: string;
  todayKey: string;
  currentTime: number;
}) {
  const seen = new Set(input.focusKey ? [input.focusKey] : []);
  const urgency: WorkspaceDatedItem[] = [];
  const upcoming: WorkspaceDatedItem[] = [];
  const dated = input.days.flatMap((day) =>
    day.events.map((event) => ({ ...event, dateKey: day.key })),
  );
  for (const item of [...input.overdue, ...dated].sort(
    (left, right) =>
      left.dateKey.localeCompare(right.dateKey) ||
      left.sort - right.sort ||
      left.key.localeCompare(right.key),
  )) {
    if (item.done || seen.has(item.key)) continue;
    const deadline =
      item.key.startsWith("homework-") || item.key.startsWith("todo-");
    if (deadline && item.dateKey <= input.todayKey) {
      urgency.push(item);
    } else if (
      item.dateKey > input.todayKey ||
      (item.dateKey === input.todayKey && item.sort >= input.currentTime)
    ) {
      upcoming.push(item);
    } else continue;
    seen.add(item.key);
  }
  return { urgency, upcoming };
}
