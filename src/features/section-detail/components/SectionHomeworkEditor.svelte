<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, untrack } from "svelte";
import EditorDialog from "#lib/components/EditorDialog.svelte";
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
  viewerId,
  onClose,
  onSaved,
}: {
  section: SectionDetailSection;
  sectionLabel: string;
  locale: string;
  copy: SectionDetailCopy;
  homework?: SectionHomework;
  viewerId: string;
  onClose: () => void;
  onSaved: (saved: SectionHomework) => void;
} = $props();

const labels = $derived(copy.homeworks);
const ownerId = untrack(() => viewerId);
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
      viewerId: ownerId,
      signal: AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(HOMEWORK_WRITE_TIMEOUT_MS),
      ]),
    });
    if (lifetime.signal.aborted) return;
    if (typeof response === "string") {
      if (response === "unauthorized") error = copy.editor.draftSignedOut;
      else if (response === "account-changed")
        error = copy.editor.draftAccountChanged;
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

<EditorDialog
  title={homework ? labels.editAction : labels.createTitle}
  submitLabel={homework ? labels.saveChanges : labels.createAction}
  copy={labels}
  {onClose}
  {saving}
  {error}
  onsubmit={submit}
>
  <p class="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg bg-muted/40 px-3 py-2 text-sm [@media(max-height:30rem)]:py-1">
    <span class="text-muted-foreground">{labels.sectionLabel}</span>
    <span class="font-medium wrap-anywhere">{sectionLabel}</span>
  </p>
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
</EditorDialog>
