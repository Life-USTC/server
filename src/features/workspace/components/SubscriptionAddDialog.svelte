<script lang="ts">
import Search from "@lucide/svelte/icons/search";
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, tick } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import * as InputGroup from "#lib/components/ui/input-group/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import { Textarea } from "#lib/components/ui/textarea/index.js";
import { appendSubscribedSectionIds } from "@/features/subscriptions/lib/subscription-import-client";
import { formatMessage } from "@/features/workspace/lib/overview-formatters";
import {
  findSubscriptionSections,
  QUICK_SEARCH_LIMIT,
  type SubscriptionMatches,
} from "@/features/workspace/lib/subscription-client-actions";
import type {
  SubscriptionsData,
  WorkspaceSubscriptionsCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { invalidateAll } from "$app/navigation";
import SubscriptionChoices from "./SubscriptionChoices.svelte";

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
  onClose: () => void;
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
const subscribed = $derived(
  new Set(
    subscriptions.subscriptions.flatMap((item) =>
      item.sections.map((section) => section.id),
    ),
  ),
);

let semesterId = $derived(
  String(
    subscriptions.currentSemesterId ??
      (isQuick ? semesters[0]?.value : "") ??
      "",
  ),
);
let text = $state("");
let matches = $state.raw<SubscriptionMatches | null>(null);
let selected = $state<number[]>([]);
let search = $state<AbortController | null>(null);
let saving = $state(false);
let error = $state("");
let heading = $state<HTMLDivElement | null>(null);
let input = $state<HTMLTextAreaElement | null>(null);
const reviewing = $derived(!isQuick && matches !== null);
const resultCount = $derived(matches?.sections.length ?? 0);
const canSearch = $derived(
  semesterId !== "" && text.trim() !== "" && !search && !saving,
);
const selection = $derived(
  selected.filter((sectionId) => !subscribed.has(sectionId)),
);

function counted(count: number, singular: string, plural: string) {
  return formatMessage(count === 1 ? singular : plural, { count });
}

const selectionTitle = $derived(
  counted(selection.length, bulk.confirmTitleOne, bulk.confirmTitle),
);
const actionLabel = $derived(
  selection.length
    ? counted(
        selection.length,
        bulk.subscribeSelectedOne,
        bulk.subscribeSelected,
      )
    : bulk.noneSelected,
);
const resultsLabel = $derived(
  counted(resultCount, quick.resultsLabelOne, quick.resultsLabel),
);

function cancelSearch() {
  search?.abort();
  search = null;
}

onDestroy(cancelSearch);

function clearResults() {
  cancelSearch();
  matches = null;
  selected = [];
  error = "";
}

async function editCodes() {
  if (saving) return;
  clearResults();
  await tick();
  input?.focus();
}

async function find(event: SubmitEvent) {
  event.preventDefault();
  if (!canSearch || reviewing || resultCount) return;
  clearResults();
  const request = new AbortController();
  search = request;
  try {
    const result = await findSubscriptionSections({
      mode,
      text,
      semesterId,
      locale,
      copy: bulk,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    });
    if (request.signal.aborted) return;
    if (!result) {
      error = bulk.invalidCodes;
      return;
    }
    matches = result;
    if (!isQuick || result.sections.length === 1) {
      selected = result.sections
        .map((section) => section.id)
        .filter((sectionId) => !subscribed.has(sectionId));
    }
    await tick();
    if (!request.signal.aborted) heading?.focus();
  } catch {
    if (!request.signal.aborted) error = bulk.searchFailed;
  } finally {
    if (search === request) search = null;
  }
}

async function subscribe() {
  if (saving || !selection.length) return;
  saving = true;
  error = "";
  let count: number;
  try {
    count = await appendSubscribedSectionIds({
      importFailedMessage: bulk.importFailed,
      selectedSectionIds: selection,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    saving = false;
    error = bulk.saveUnconfirmed;
    return;
  }
  try {
    await invalidateAll();
    toast.success(
      formatMessage(bulk.successDescription, {
        count,
        plural: count === 1 ? "" : "s",
      }),
    );
  } catch {
    toast.error(bulk.refreshFailed);
  }
  onClose();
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
    class="flex max-w-lg flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
  >
    <Dialog.Header
      bind:ref={heading}
      tabindex={-1}
      class="shrink-0 px-5 pt-5 pb-3 outline-none [&_[data-slot=dialog-title]]:leading-snug"
      heading={isQuick ? quick.title : reviewing ? selectionTitle : bulk.title}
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

    <form class="flex min-h-0 flex-col" onsubmit={find}>
      <div class="grid min-h-0 gap-4 overflow-y-auto px-5 pt-1 pb-5">
        {#if !reviewing}
          <Field.Field for={`${id}-semester`} label={bulk.semesterLabel}>
            <NativeSelect.Root
              id={`${id}-semester`}
              bind:value={semesterId}
              onchange={clearResults}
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
                  bind:value={text}
                  oninput={clearResults}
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
                bind:value={text}
                oninput={clearResults}
                placeholder={bulk.placeholder}
                rows={4}
              />
              <Field.Description>
                {bulk.descriptionPrefix} <a href="https://jw.ustc.edu.cn" target="_blank" rel="noopener noreferrer">{bulk.undergraduateSystem}</a> {bulk.descriptionConjunction} <a href="https://yjs1.ustc.edu.cn" target="_blank" rel="noopener noreferrer">{bulk.graduateSystem}</a>{bulk.description}
              </Field.Description>
            </Field.Field>
          {/if}
        {/if}

        {#if matches}
          {#if reviewing}
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-medium">{semesters.find((semester) => semester.value === semesterId)?.label}</span>
              <Button variant="outline" size="sm" disabled={saving} onclick={editCodes}>{bulk.editCodes}</Button>
            </div>
          {/if}
          {#if resultCount}
            <fieldset class="grid min-w-0 gap-2">
              <legend class={isQuick ? "pb-2 text-sm font-medium" : "sr-only"} aria-live="polite">
                {isQuick ? resultsLabel : selectionTitle}
              </legend>
              {#if isQuick && resultCount === QUICK_SEARCH_LIMIT}
                <p class="text-xs text-muted-foreground">{quick.resultsDescription}</p>
              {/if}
              {#if matches.sections.every((section) => subscribed.has(section.id))}
                <p class="text-sm text-muted-foreground">{quick.allSubscribed}</p>
              {/if}
              <SubscriptionChoices
                {matches}
                {copy}
                {locale}
                {subscribed}
                bind:selected
                disabled={saving}
              />
            </fieldset>
          {:else}
            <CollectionEmpty
              variant="compact"
              title={isQuick ? quick.emptyTitle : bulk.noMatches}
              description={isQuick ? quick.emptyDescription : bulk.checkSemester}
            />
          {/if}
          {#if matches.unmatchedCodes.length}
            <div class="grid gap-1 rounded-lg bg-muted p-3 text-sm">
              <span class="font-medium">{formatMessage(bulk.unmatchedCodes, { count: matches.unmatchedCodes.length })}</span>
              {#each matches.unmatchedCodes as code (code)}
                {@const suggestions = matches.suggestions[code]}
                <div class="text-muted-foreground [overflow-wrap:anywhere]">
                  <span class="font-mono text-xs">{code}</span>
                  {#if suggestions?.length}
                    <span>{formatMessage(bulk.suggestions, { codes: suggestions.join(", ") })}</span>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        {/if}
      </div>

      {#if error}
        <Field.Error class="shrink-0 px-5 pb-3">{error}</Field.Error>
      {/if}
      <Dialog.Actions class="mx-0 mb-0 shrink-0" cancelLabel={bulk.cancel} onCancel={onClose} cancelDisabled={saving}>
        {#if reviewing || resultCount}
          <Button
            type="button"
            disabled={saving || selection.length === 0}
            loading={saving}
            onclick={subscribe}
          >
            {saving ? quick.subscribing : actionLabel}
          </Button>
        {:else}
          <Button type="submit" loading={!!search} disabled={!canSearch}>
            {#if isQuick}
              {search ? quick.searching : quick.searchButton}
            {:else}
              {search ? bulk.matching : bulk.matchButton}
            {/if}
          </Button>
        {/if}
      </Dialog.Actions>
    </form>
  </Dialog.Content>
</Dialog.Root>
