<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, untrack } from "svelte";
import * as Field from "#lib/components/ui/field/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import HomeworkEditorDialog from "@/features/homeworks/components/HomeworkEditorDialog.svelte";
import HomeworkEditorFields from "@/features/homeworks/components/HomeworkEditorFields.svelte";
import { HOMEWORK_WRITE_TIMEOUT_MS } from "@/features/homeworks/lib/homework-limits";
import { initialHomeworkTimestampDraft } from "@/features/homeworks/lib/homework-timestamp-defaults";
import type { SubmitFunction } from "$app/forms";
import { actionResultError, validateCreateHomeworkForm } from "../lib/forms";
import type {
  WorkspaceHomeworkSectionOption,
  WorkspaceHomeworksCopy,
  WorkspaceTabCopy,
} from "../lib/workspace-controller-types";

let {
  copy,
  commentsCopy,
  sections,
  sectionLabel,
  locale,
  onClose,
}: {
  copy: WorkspaceHomeworksCopy;
  commentsCopy: WorkspaceTabCopy<"homeworks">["comments"];
  sections: WorkspaceHomeworkSectionOption[];
  sectionLabel: (section: WorkspaceHomeworkSectionOption) => string;
  locale: string;
  onClose: () => void;
} = $props();

const dates = $state(initialHomeworkTimestampDraft());
let sectionId = $state(untrack(() => String(sections[0]?.id ?? "")));
const selected = $derived(
  sections.find((section) => String(section.id) === sectionId),
);
let error = $state("");
let saving = $state(false);
let cancelSave: (() => void) | undefined;
onDestroy(() => cancelSave?.());

const submit: SubmitFunction = ({ cancel, controller, formData }) => {
  if (saving) return cancel();
  error = validateCreateHomeworkForm(formData, copy);
  if (error) return cancel();

  saving = true;
  const timer = setTimeout(() => {
    controller.abort();
    saving = false;
    error = copy.createUnconfirmed;
  }, HOMEWORK_WRITE_TIMEOUT_MS);
  cancelSave = () => {
    clearTimeout(timer);
    controller.abort();
  };
  return async ({ result, update }) => {
    clearTimeout(timer);
    if (controller.signal.aborted) return;
    cancelSave = undefined;
    if (result.type === "failure") {
      error = actionResultError(result, copy.createFailed);
      saving = false;
      return;
    }
    if (
      result.type !== "redirect" ||
      result.status !== 303 ||
      result.location !== "/workspace/homeworks"
    ) {
      error = copy.createUnconfirmed;
      saving = false;
      return;
    }
    onClose();
    toast.success(copy.createSuccess);
    await update({ navigate: false });
  };
};
</script>

<HomeworkEditorDialog
  title={copy.createTitle}
  submitLabel={copy.createAction}
  {copy}
  {onClose}
  {saving}
  {error}
  submitAction={submit}
>
  <Field.Field data-disabled={saving ? "true" : undefined}>
    <Field.Label for="workspace-homework-section">{copy.sectionLabel}</Field.Label>
    <div class="grid min-w-0">
      <NativeSelect.Root
        bind:value={sectionId}
        disabled={saving}
        class="col-start-1 row-start-1 w-full min-w-0 [&>select]:h-full [&>select]:min-h-11 [&>select]:text-transparent"
        id="workspace-homework-section"
        name="sectionId"
        required
      >
        {#each sections as section (section.id)}
          <option value={String(section.id)}>{sectionLabel(section)}</option>
        {/each}
      </NativeSelect.Root>
      {#if selected}
        <!-- The native control keeps its mobile picker. Its selected text cannot wrap. -->
        <span
          aria-hidden="true"
          class="pointer-events-none relative col-start-1 row-start-1 min-w-0 self-center py-2 pr-9 pl-3 text-sm break-words forced-colors:hidden"
          class:opacity-50={saving}
        >{sectionLabel(selected)}</span>
      {/if}
    </div>
  </Field.Field>
  <HomeworkEditorFields
    sectionJwId={selected?.jwId}
    classStarts={selected?.nextClassStarts ?? []}
    {locale}
    semester={{ start: selected?.semesterStart, end: selected?.semesterEnd, showStartShortcut: Boolean(selected?.semesterStart) }}
    {commentsCopy}
    {copy}
    disabled={saving}
    idPrefix="workspace-homework"
    markdownModeLabel={commentsCopy.markdownModeLabel}
    bind:publishedAt={dates.publishedAt}
    bind:submissionDueAt={dates.submissionDueAt}
    bind:submissionStartAt={dates.submissionStartAt}
  />
</HomeworkEditorDialog>
