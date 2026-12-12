import { scheduleInvalidateCalendarExportsForSection } from "@/features/calendar/server/calendar-export-invalidation";
import { prisma } from "@/lib/db/prisma";
import { invalidateCloudflareCatalogRepresentations } from "@/lib/ports/runtime";

export async function invalidateDescriptionRepresentations(
  homeworkId: string | null | undefined,
) {
  if (homeworkId == null) {
    await invalidateCloudflareCatalogRepresentations();
    return;
  }

  const homework = await prisma.homework.findUnique({
    where: { id: homeworkId },
    select: { sectionId: true },
  });
  if (homework) scheduleInvalidateCalendarExportsForSection(homework.sectionId);
}
