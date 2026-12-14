<script lang="ts">
import { untrack } from "svelte";
import EditorDialog from "#lib/components/EditorDialog.svelte";
import * as Field from "#lib/components/ui/field/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import HomeworkEditorFields from "@/features/homeworks/components/HomeworkEditorFields.svelte";
import { HOMEWORK_WRITE_TIMEOUT_MS } from "@/features/homeworks/lib/homework-limits";
import { initialHomeworkTimestampDraft } from "@/features/homeworks/lib/homework-timestamp-defaults";
import { editorSubmission } from "../lib/editor-submission.svelte";
import { validateCreateHomeworkForm } from "../lib/forms";
import type {
  WorkspaceHomeworkSectionOption,
  WorkspaceHomeworksCopy,
  WorkspaceTabCopy,
} from "../lib/workspace-controller-types";

let {
  viewerId,
  copy,
  commentsCopy,
  sections,
  sectionLabel,
  locale,
  onClose,
}: {
  viewerId: string;
  copy: WorkspaceHomeworksCopy;
  commentsCopy: WorkspaceTabCopy<"homeworks">["comments"];
  sections: WorkspaceHomeworkSectionOption[];
  sectionLabel: (section: WorkspaceHomeworkSectionOption) => string;
  locale: string;
  onClose: () => void;
} = $props();

const ownerId = untrack(() => viewerId);
const dates = $state(initialHomeworkTimestampDraft());
let sectionId = $state(untrack(() => String(sections[0]?.id ?? "")));
const selected = $derived(
  sections.find((section) => String(section.id) === sectionId),
);

const { feedback, submit } = editorSubmission((data) => ({
  validationError: validateCreateHomeworkForm(data, copy),
  successPath: "/workspace/homeworks",
  timeoutMs: HOMEWORK_WRITE_TIMEOUT_MS,
  failed: copy.createFailed,
  unconfirmed: copy.createUnconfirmed,
  success: copy.createSuccess,
  refreshFailed: copy.refreshFailed,
  onClose,
}));
const saving = $derived(feedback.saving);
</script>

<EditorDialog
  title={copy.createTitle}
  submitLabel={copy.createAction}
  {copy}
  {onClose}
  {saving}
  error={feedback.error}
  submission={{ action: "?/createHomework", submit }}
>
  <input name="expectedUserId" type="hidden" value={ownerId} />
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
</EditorDialog>
