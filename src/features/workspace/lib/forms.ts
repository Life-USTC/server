import {
  getHomeworkDateValidationError,
  getHomeworkDescriptionValidationError,
  getHomeworkTitleValidationError,
} from "@/features/homeworks/lib/homework-schema";

type HomeworkFormCopy = {
  errorTitleRequired: string;
  errorTitleTooLong: string;
  errorDescriptionTooLong: string;
  errorSectionNotFound: string;
  errorInvalidSubmissionDue: string;
};

export function validateCreateHomeworkForm(
  formData: FormData,
  copy: HomeworkFormCopy,
) {
  const title = String(formData.get("title") ?? "").trim();
  const titleError = getHomeworkTitleValidationError(title);
  if (titleError === "required") return copy.errorTitleRequired;
  if (titleError === "too_long") {
    return copy.errorTitleTooLong;
  }
  const description = String(formData.get("description") ?? "").trim();
  if (getHomeworkDescriptionValidationError(description)) {
    return copy.errorDescriptionTooLong;
  }
  if (!String(formData.get("sectionId") ?? "").trim()) {
    return copy.errorSectionNotFound;
  }
  if (
    getHomeworkDateValidationError(formData.get("publishedAt")) ||
    getHomeworkDateValidationError(formData.get("submissionStartAt")) ||
    getHomeworkDateValidationError(formData.get("submissionDueAt"))
  ) {
    return copy.errorInvalidSubmissionDue;
  }
  return "";
}
