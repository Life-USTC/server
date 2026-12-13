import { loadSectionHomeworkDetail } from "./homeworks";
import type {
  HomeworkAuditLog,
  SectionHomework,
} from "./section-detail-controller-types";
import type { SectionDetailHomeworkActionInput } from "./section-detail-homework-action-types";
import { fetchSectionPersonalData } from "./section-personal-client";

export function createSectionHomeworkLoadAction(
  input: SectionDetailHomeworkActionInput,
) {
  async function loadHomeworks() {
    const homeworkCopy = input.getHomeworkCopy();
    const sectionId = input.getSectionId();
    try {
      const { homeworkData: payload } = await fetchSectionPersonalData({
        jwId: input.getSectionJwId(),
        focusedHomeworkId: null,
      });
      if (input.getSectionId() !== sectionId) return;
      input.setHomeworkViewer(payload.viewer ?? input.getHomeworkViewer());
      const homeworks = payload.homeworks ?? input.getHomeworks();
      input.setHomeworks(homeworks);
      input.setHomeworkAuditLogs([]);
      const selectedHomework = input.getSelectedHomework();
      if (selectedHomework) {
        const refreshedHomework = homeworks.find(
          (homework) => homework.id === selectedHomework.id,
        );
        if (!refreshedHomework) {
          input.setSelectedHomework(selectedHomework);
          return;
        }

        try {
          const detail = await loadSectionHomeworkDetail<
            SectionHomework,
            HomeworkAuditLog
          >(selectedHomework.id, homeworkCopy.loadFailed);
          if (input.getSelectedHomework()?.id !== selectedHomework.id) return;
          const { section: _section, ...scopedHomework } = detail.homework;
          input.setSelectedHomework(scopedHomework);
          input.setHomeworkAuditLogs(detail.auditLogs);
        } catch {
          if (input.getSelectedHomework()?.id !== selectedHomework.id) return;
          input.setSelectedHomework({
            ...selectedHomework,
            ...refreshedHomework,
          });
        }
      }
    } catch {
      if (input.getSectionId() !== sectionId) return;
      input.onError(homeworkCopy.loadFailed);
    }
  }

  return { loadHomeworks };
}
