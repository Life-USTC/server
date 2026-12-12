export function formatExamTypeLabel(
  examType: number | null | undefined,
  tSection: (key: "examTypeMidterm" | "examTypeFinal" | "examEvent") => string,
) {
  return examType === 1
    ? tSection("examTypeMidterm")
    : examType === 2
      ? tSection("examTypeFinal")
      : tSection("examEvent");
}
