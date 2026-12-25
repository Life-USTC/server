<script lang="ts">
import Search from "@lucide/svelte/icons/search";
import { toast } from "@ui-sdk/svelte/toast";
import { tick, untrack } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import * as InputGroup from "#lib/components/ui/input-group/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import { Textarea } from "#lib/components/ui/textarea/index.js";
import {
  GRADUATE_ACADEMIC_PORTAL_URL,
  UNDERGRADUATE_ACADEMIC_PORTAL_URL,
} from "@/features/subscriptions/lib/academic-portals";
import {
  SubscriptionDraft,
  type SubscriptionSave,
} from "@/features/workspace/lib/subscription-draft.svelte";
import type {
  SubscriptionsData,
  WorkspaceSubscriptionsCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { formatMessage } from "@/shared/lib/format-message";
import { invalidateAll } from "$app/navigation";
import SubscriptionReview from "./SubscriptionReview.svelte";
import SubscriptionSaveNotice from "./SubscriptionSaveNotice.svelte";

let {
  mode,
  subscriptions,
  locale,
  copy,
  onClose,
}: {
  mode: "quick" | "bulk";
  subscriptions: SubscriptionsData;
  locale: string;
  copy: WorkspaceSubscriptionsCopy;
  onClose: (saved?: boolean) => void;
} = $props();

const id = $props.id();
const { quickAdd: quick, bulkImport: bulk } = $derived(copy);
const isQuick = $derived(mode === "quick");
const semesters = $derived(
  subscriptions.semesters.map((semester) => ({
    value: String(semester.id),
    label: formatSemesterName(locale, semester.nameCn),
  })),
);
let subscribed = $derived(
  new Set(
    subscriptions.subscriptions.flatMap((item) =>
      item.sections.map((section) => section.id),
    ),
  ),
);

let semesterId = $state(
  untrack(() =>
    String(
      subscriptions.currentSemesterId ??
        (isQuick ? semesters[0]?.value : "") ??
        "",
    ),
  ),
);
const draft = new SubscriptionDraft(() => ({
  mode,
  locale,
  copy,
  semesterId,
  subscribed,
}));
let heading = $state<HTMLDivElement | null>(null);
let input = $state<HTMLTextAreaElement | null>(null);
const matches = $derived(draft.matches);
const reviewing = $derived(!isQuick && matches !== null);
const resultCount = $derived(matches?.sections.length ?? 0);
const saving = $derived(draft.saving);

async function editCodes() {
  draft.clear();
  await tick();
  input?.focus();
}

async function find(event: SubmitEvent) {
  event.preventDefault();
  if (reviewing || resultCount || !(await draft.find())) return;
  await tick();
  if (draft.matches) heading?.focus();
}

async function saved(save: SubscriptionSave) {
  try {
    await invalidateAll();
    if (!save.partial) toast.success(save.summary);
  } catch {
    toast.error(bulk.refreshFailed);
  }
  if (save.partial) {
    subscribed = new Set([...subscribed, ...save.matchedSectionIds]);
    draft.showResult(save);
  } else {
    onClose(true);
  }
}
</script>

<Dialog.Root
  open
  dismissible={!saving}
  onOpenChange={(open) => { if (!open && !saving) onClose(); }}
>
  <Dialog.Content
    showCloseButton={!saving}
    closeLabel={copy.closeDetails}
    class="@container/add flex max-w-lg flex-col gap-0 p-0 sm:max-w-lg"
  >
    <Dialog.Header
      bind:ref={heading}
      tabindex={-1}
      class="shrink-0 px-5 pt-5 pb-3 wrap-anywhere outline-none @max-[16rem]/add:ps-3 [&_[data-slot=dialog-title]]:leading-snug"
      heading={isQuick ? quick.title : reviewing ? draft.selectionTitle : bulk.title}
    >
      {#if isQuick}
        <Dialog.Description>{quick.description}</Dialog.Description>
      {:else if matches}
        <Dialog.Description>
          {formatMessage(bulk.matchedSummary, { matched: matches.sections.length, unmatched: matches.unmatchedCodes.length })}
        </Dialog.Description>
      {:else}
        <Dialog.Description>{bulk.instructions}</Dialog.Description>
      {/if}
    </Dialog.Header>

    <!-- When the header and actions would crowd out the results, scroll the entire dialog. -->
    <form class="flex min-h-0 flex-col @max-[16rem]/add:shrink-0 [@media(max-height:30rem)]:shrink-0" onsubmit={find}>
      <div class="grid min-h-0 grid-cols-1 gap-4 overflow-y-auto px-5 pt-1 pb-5 @max-[16rem]/add:px-3">
        <SubscriptionSaveNotice {draft} />
        {#if !reviewing}
          <Field.Field for={`${id}-semester`} label={bulk.semesterLabel}>
            <NativeSelect.Root
              id={`${id}-semester`}
              bind:value={semesterId}
              onchange={draft.clear}
              disabled={saving}
              class="w-full"
              options={semesters}
              emptyLabel={isQuick ? undefined : bulk.semesterPlaceholder}
            />
          </Field.Field>

          {#if isQuick}
            <Field.Field for={`${id}-query`} label={quick.codeLabel}>
              <InputGroup.Root>
                <InputGroup.Input
                  id={`${id}-query`}
                  bind:value={draft.text}
                  oninput={draft.clear}
                  disabled={saving}
                  placeholder={quick.placeholder}
                />
                <InputGroup.Addon aria-hidden="true"><Search /></InputGroup.Addon>
              </InputGroup.Root>
            </Field.Field>
          {:else}
            <Field.Field for={`${id}-codes`} label={bulk.sectionCodesLabel}>
              <Textarea
                id={`${id}-codes`}
                bind:ref={input}
                bind:value={draft.text}
                oninput={draft.clear}
                placeholder={bulk.placeholder}
                rows={4}
              />
              <Field.Description>
                {bulk.descriptionPrefix} <a href={UNDERGRADUATE_ACADEMIC_PORTAL_URL} target="_blank" rel="noopener noreferrer">{bulk.undergraduateSystem}</a> {bulk.descriptionConjunction} <a href={GRADUATE_ACADEMIC_PORTAL_URL} target="_blank" rel="noopener noreferrer">{bulk.graduateSystem}</a>{bulk.description}
              </Field.Description>
            </Field.Field>
          {/if}
        {/if}

        {#if matches}
          {#if reviewing}
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-sm font-medium">{semesters.find((semester) => semester.value === semesterId)?.label}</span>
              <Button variant="outline" size="sm" disabled={saving} onclick={editCodes}>{bulk.editCodes}</Button>
            </div>
          {/if}
          <SubscriptionReview {draft} />
        {/if}
      </div>

      {#if draft.error}
        <Field.Error class="shrink-0 px-5 pb-3">{draft.error}</Field.Error>
      {/if}
      <Dialog.Actions class="mx-0 mb-0 shrink-0" cancelLabel={bulk.cancel} onCancel={() => onClose()} cancelDisabled={saving}>
        {#if reviewing || resultCount}
          <Button
            type="button"
            class="text-balance whitespace-normal"
            disabled={saving || draft.selection.length === 0}
            loading={saving}
            onclick={() => draft.subscribe(saved)}
          >
            {saving ? quick.subscribing : draft.actionLabel}
          </Button>
        {:else}
          <Button type="submit" class="text-balance whitespace-normal" loading={draft.searching} disabled={!draft.canSearch}>
            {#if isQuick}
              {draft.searching ? quick.searching : quick.searchButton}
            {:else}
              {draft.searching ? bulk.matching : bulk.matchButton}
            {/if}
          </Button>
        {/if}
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>
