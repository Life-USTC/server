<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, untrack } from "svelte";
import * as Field from "#lib/components/ui/field/index.js";
import HomeworkEditorDialog from "@/features/homeworks/components/HomeworkEditorDialog.svelte";
import HomeworkEditorFields from "@/features/homeworks/components/HomeworkEditorFields.svelte";
import { HOMEWORK_WRITE_TIMEOUT_MS } from "@/features/homeworks/lib/homework-limits";
import {
  dateTimeInputValue,
  initialHomeworkTimestampDraft,
} from "@/features/homeworks/lib/homework-timestamp-defaults";
import { saveSectionHomework } from "../lib/homeworks";
import type {
  SectionDetailCopy,
  SectionDetailSection,
  SectionHomework,
} from "../lib/section-detail-controller-types";
import {
  homeworkTitleInputValue,
  sectionHomeworkChanges,
  sectionHomeworkPayloadFromFormData,
} from "../lib/section-detail-homework-form";

let {
  section,
  sectionLabel,
  locale,
  copy,
  homework,
  onClose,
  onSaved,
}: {
  section: SectionDetailSection;
  sectionLabel: string;
  locale: string;
  copy: SectionDetailCopy;
  homework?: SectionHomework;
  onClose: () => void;
  onSaved: (saved: SectionHomework) => void;
} = $props();

const labels = $derived(copy.homeworks);
const dates = $state(
  untrack(() =>
    homework
      ? {
          publishedAt: dateTimeInputValue(homework.publishedAt),
          submissionStartAt: dateTimeInputValue(homework.submissionStartAt),
          submissionDueAt: dateTimeInputValue(homework.submissionDueAt),
        }
      : initialHomeworkTimestampDraft(),
  ),
);
const lifetime = new AbortController();
onDestroy(() => lifetime.abort());
let saving = $state(false);
let error = $state("");

async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (saving) return;
  const result = sectionHomeworkPayloadFromFormData({
    formData: new FormData(event.currentTarget as HTMLFormElement),
    homeworkCopy: labels,
    timestamps: dates,
  });
  error = result.error;
  if (!result.payload) return;

  const input = homework
    ? {
        homeworkId: homework.id,
        payload: sectionHomeworkChanges(homework, result.payload),
      }
    : { payload: result.payload };
  if (!Object.keys(input.payload).length) {
    onClose();
    return;
  }

  saving = true;
  const unconfirmed = homework
    ? labels.updateUnconfirmed
    : labels.createUnconfirmed;
  let saved: SectionHomework;
  try {
    const response = await saveSectionHomework({
      ...input,
      sectionId: section.id,
      signal: AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(HOMEWORK_WRITE_TIMEOUT_MS),
      ]),
    });
    if (lifetime.signal.aborted) return;
    if (typeof response === "string") {
      if (response === "unauthorized") error = labels.errorUnauthorized;
      else if (response === "rejected")
        error = homework ? labels.updateFailed : labels.createFailed;
      else error = unconfirmed;
      return;
    }
    saved = response;
  } catch {
    if (!lifetime.signal.aborted) error = unconfirmed;
    return;
  } finally {
    saving = false;
  }

  toast.success(homework ? labels.updateSuccess : labels.createSuccess);
  onClose();
  onSaved(saved);
}
</script>

<HomeworkEditorDialog
  title={homework ? labels.editAction : labels.createTitle}
  submitLabel={homework ? labels.saveChanges : labels.createAction}
  copy={labels}
  {onClose}
  {saving}
  {error}
  onsubmit={submit}
>
  <Field.Field class="rounded-lg bg-muted/40 p-3">
    <Field.Title>{labels.sectionLabel}</Field.Title>
    <p class="break-words text-sm font-medium">{sectionLabel}</p>
  </Field.Field>
  <HomeworkEditorFields
    sectionJwId={section.jwId}
    {locale}
    semester={{ start: section.semester?.startDate, end: section.semester?.endDate }}
    commentsCopy={copy.comments}
    copy={labels}
    disabled={saving}
    idPrefix="section-homework"
    title={homeworkTitleInputValue(homework?.title ?? "")}
    description={homework?.description?.content ?? ""}
    isMajor={homework?.isMajor}
    requiresTeam={homework?.requiresTeam}
    bind:publishedAt={dates.publishedAt}
    bind:submissionDueAt={dates.submissionDueAt}
    bind:submissionStartAt={dates.submissionStartAt}
  />
</HomeworkEditorDialog>
