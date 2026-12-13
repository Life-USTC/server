<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy } from "svelte";
import * as Field from "#lib/components/ui/field/index.js";
import HomeworkCreateDialog from "@/features/homeworks/components/HomeworkCreateDialog.svelte";
import HomeworkEditorFields from "@/features/homeworks/components/HomeworkEditorFields.svelte";
import type {
  HomeworkFormCommentsCopy,
  HomeworkSemesterDates,
} from "@/features/homeworks/components/homework-form-types";
import { HOMEWORK_CREATE_TIMEOUT_MS } from "@/features/homeworks/lib/homework-limits";
import { initialHomeworkTimestampDraft } from "@/features/homeworks/lib/homework-timestamp-defaults";
import { createSectionHomework } from "../lib/homeworks";
import type { HomeworkCopy } from "../lib/section-detail-homework-action-types";
import { sectionHomeworkPayloadFromFormData } from "../lib/section-detail-homework-form";

let {
  semester,
  sectionId,
  classSectionJwId,
  classStarts,
  locale,
  onClose,
  onCreated,
  commentsCopy,
  homeworkCopy,
  sectionLabel,
}: {
  semester: HomeworkSemesterDates;
  sectionId: number;
  classSectionJwId: number | string;
  classStarts: string[];
  locale: string;
  onClose: () => void;
  onCreated: () => Promise<void>;
  commentsCopy: HomeworkFormCommentsCopy;
  homeworkCopy: HomeworkCopy;
  sectionLabel: string;
} = $props();

const dates = $state(initialHomeworkTimestampDraft());
const lifetime = new AbortController();
onDestroy(() => lifetime.abort());
let saving = $state(false);
let error = $state("");

async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (saving) return;
  const result = sectionHomeworkPayloadFromFormData({
    formData: new FormData(event.currentTarget as HTMLFormElement),
    homeworkCopy,
    timestamps: dates,
  });
  error = result.error;
  if (!result.payload) return;

  saving = true;
  const signal = AbortSignal.any([
    lifetime.signal,
    AbortSignal.timeout(HOMEWORK_CREATE_TIMEOUT_MS),
  ]);
  try {
    const status = await createSectionHomework(
      sectionId,
      result.payload,
      signal,
    );
    if (lifetime.signal.aborted) return;
    if (status === "unauthorized") {
      error = homeworkCopy.errorUnauthorized;
      return;
    }
    if (status !== "created" || signal.aborted) {
      error =
        status === "rejected"
          ? homeworkCopy.createFailed
          : homeworkCopy.createUnconfirmed;
      return;
    }
  } catch {
    if (!lifetime.signal.aborted) error = homeworkCopy.createUnconfirmed;
    return;
  } finally {
    saving = false;
  }

  onClose();
  toast.success(homeworkCopy.createSuccess);
  await onCreated();
}
</script>

<HomeworkCreateDialog copy={homeworkCopy} {onClose} {saving} {error} onsubmit={submit}>
  <Field.Field class="rounded-lg bg-muted/40 p-3">
    <Field.Title>{homeworkCopy.sectionLabel}</Field.Title>
    <p class="break-words text-sm font-medium">{sectionLabel}</p>
  </Field.Field>
  <HomeworkEditorFields
    sectionJwId={classSectionJwId}
    {classStarts}
    {locale}
    {semester}
    {commentsCopy}
    copy={homeworkCopy}
    disabled={saving}
    idPrefix="section-homework"
    bind:publishedAt={dates.publishedAt}
    bind:submissionDueAt={dates.submissionDueAt}
    bind:submissionStartAt={dates.submissionStartAt}
  />
</HomeworkCreateDialog>
