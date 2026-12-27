import { isHomeworkPendingForViewer } from "@/features/homeworks/lib/homework-completion-state";
import { splitRoomLabels } from "@/features/rooms/lib/room-map-types";
import { matchTableFilter, type TableFilterField } from "@/lib/table-filters";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";
import { namePrimary } from "./localized-names";
import type {
  ExamRow,
  WorkspaceHomeworkItem,
  WorkspaceTabCopy,
  WorkspaceTodoItem,
} from "./workspace-controller-types";

type RowFilter<Row> = TableFilterField & {
  read: (row: Row) => Parameters<typeof matchTableFilter>[0];
};

export function filterWorkspaceTable<Row>(
  rows: Row[],
  fields: RowFilter<Row>[],
  values: Record<string, string>,
): Row[] {
  const active = fields.filter(({ name }) => values[name]?.trim());
  return active.length
    ? rows.filter((row) =>
        active.every((field) =>
          matchTableFilter(field.read(row), field, values),
        ),
      )
    : rows;
}

function options(values: (string | null | undefined)[]) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))]
    .sort()
    .map((value) => ({ value: encodeURIComponent(value), label: value }));
}

function optionValue(value: string | null | undefined) {
  return value == null ? null : encodeURIComponent(value);
}

function dateValue(value: unknown) {
  return typeof value === "string" || value instanceof Date
    ? formatShanghaiDate(value)
    : null;
}

function timeValue(value: number | null) {
  return value == null ? null : formatTime(value);
}

export function todoTableFields({
  todos: copy,
}: Pick<WorkspaceTabCopy<"todos">, "todos">): RowFilter<WorkspaceTodoItem>[] {
  return [
    { name: "title", label: copy.titleLabel, read: (row) => row.title },
    {
      name: "completion",
      label: copy.statusLabel,
      options: [
        { value: "incomplete", label: String(copy.filterIncomplete) },
        { value: "completed", label: String(copy.filterCompleted) },
      ],
      read: (row) => (row.completed ? "completed" : "incomplete"),
    },
    {
      name: "priority",
      label: copy.priorityLabel,
      options: Object.entries(copy.priority).map(([value, label]) => ({
        value,
        label,
      })),
      read: (row) => row.priority,
    },
    {
      name: "dueAt",
      label: copy.dueAtLabel,
      type: "date",
      read: (row) => dateValue(row.dueAt),
    },
    { name: "content", label: copy.contentLabel, read: (row) => row.content },
  ];
}

export function homeworkTableFields(
  {
    homeworks: copy,
    common,
  }: Pick<WorkspaceTabCopy<"homeworks">, "homeworks" | "common">,
  rows: WorkspaceHomeworkItem[],
  now: Date,
): RowFilter<WorkspaceHomeworkItem>[] {
  return [
    {
      name: "completion",
      label: common.taskFilters.myStatus,
      options: [
        { value: "incomplete", label: copy.filterIncomplete },
        { value: "completed", label: copy.filterCompleted },
        { value: "advisory", label: copy.noCompletionRequired },
        { value: "overdue", label: copy.overdueLabel },
      ],
      read: (row) => [
        ...(row.completion ? ["completed"] : []),
        ...(isHomeworkPendingForViewer(row, now) ? ["incomplete"] : []),
        ...(row.completionRequired === false ? ["advisory"] : []),
        ...(!row.completion &&
        row.completionRequired !== false &&
        row.submissionDueAt &&
        new Date(row.submissionDueAt) < now
          ? ["overdue"]
          : []),
      ],
    },
    {
      name: "course",
      label: common.courses,
      options: options(rows.map((row) => row.section?.courseName)),
      read: (row) => optionValue(row.section?.courseName),
    },
    {
      name: "semester",
      label: common.semesters,
      options: options(rows.map((row) => row.section?.semesterName)),
      read: (row) => optionValue(row.section?.semesterName),
    },
    { name: "title", label: copy.titleLabel, read: (row) => row.title },
    {
      name: "submissionDueAt",
      label: copy.submissionDue,
      type: "date",
      read: (row) => dateValue(row.submissionDueAt),
    },
    {
      name: "flags",
      label: common.taskFilters.attributes,
      options: [
        { value: "major", label: copy.tagMajor },
        { value: "team", label: copy.tagTeam },
      ],
      read: (row) => [
        ...(row.isMajor ? ["major"] : []),
        ...(row.requiresTeam ? ["team"] : []),
      ],
    },
    {
      name: "section",
      label: common.sections,
      options: options(rows.map((row) => row.section?.code)),
      read: (row) => optionValue(row.section?.code),
    },
    {
      name: "publishedAt",
      label: copy.publishedAt,
      type: "date",
      read: (row) => dateValue(row.publishedAt),
    },
    {
      name: "submissionStartAt",
      label: copy.submissionStart,
      type: "date",
      read: (row) => dateValue(row.submissionStartAt),
    },
    {
      name: "description",
      label: copy.descriptionLabel,
      read: (row) => row.description,
    },
  ];
}

export function examTableFields(
  copy: WorkspaceTabCopy<"exams">,
  rows: ExamRow[],
): RowFilter<ExamRow>[] {
  const c = copy.sectionDetail;
  return [
    {
      name: "course",
      label: copy.subscriptions.courseName,
      options: options(rows.map((row) => row.courseName)),
      read: (row) => optionValue(row.courseName),
    },
    {
      name: "section",
      label: copy.subscriptions.section,
      options: options(rows.map((row) => row.section.code)),
      read: (row) => optionValue(row.section.code),
    },
    {
      name: "semester",
      label: copy.common.semesters,
      options: options(rows.map((row) => namePrimary(row.section.semester))),
      read: (row) => optionValue(namePrimary(row.section.semester)),
    },
    {
      name: "completion",
      label: copy.workspace.nav.exams.status,
      options: [
        {
          value: "incomplete",
          label: copy.workspace.nav.exams.filterIncomplete,
        },
        { value: "undated", label: c.examDateTBD },
        { value: "completed", label: copy.workspace.nav.exams.filterCompleted },
      ],
      read: (row) =>
        !row.dateKey ? "undated" : row.completed ? "completed" : "incomplete",
    },
    {
      name: "examDate",
      label: c.examDate,
      type: "date",
      read: (row) => dateValue(row.examDate),
    },
    {
      name: "startTime",
      label: String(c.examStartTime),
      type: "time",
      read: (row) => timeValue(row.startTime),
    },
    {
      name: "endTime",
      label: String(c.examEndTime),
      type: "time",
      read: (row) => timeValue(row.endTime),
    },
    {
      name: "examMode",
      label: String(c.examMode),
      options: options(rows.map((row) => row.examMode)),
      read: (row) => optionValue(row.examMode),
    },
    {
      name: "rooms",
      label: c.room,
      options: options(rows.flatMap((row) => splitRoomLabels(row.rooms))),
      read: (row) => splitRoomLabels(row.rooms).map(encodeURIComponent),
    },
    {
      name: "examType",
      label: String(c.examType),
      options: [
        { value: "1", label: c.examTypeMidterm },
        { value: "2", label: c.examTypeFinal },
      ],
      read: (row) => row.examType,
    },
    {
      name: "examBatch",
      label: String(c.examBatch),
      options: options(rows.map((row) => namePrimary(row.examBatch))),
      read: (row) => optionValue(namePrimary(row.examBatch)),
    },
    {
      name: "examTakeCount",
      label: c.examCount,
      type: "number",
      min: 0,
      step: 1,
      read: (row) => row.examTakeCount,
    },
  ];
}
