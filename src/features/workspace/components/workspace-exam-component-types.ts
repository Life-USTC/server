import type { ExamRow } from "@/features/workspace/lib/workspace-controller-types";

export type WorkspaceCardView = "cards" | "list";

export type ExamDisplayRow = {
  id: ExamRow["id"];
  href: string;
  course: string;
  section: string;
  semester: string;
  date: string;
  time: string;
  status: string;
  mode: ExamRow["examMode"];
  metadata: string[];
  rooms: ExamRow["rooms"];
};
