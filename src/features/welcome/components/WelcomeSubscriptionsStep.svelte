<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import ArrowRight from "@lucide/svelte/icons/arrow-right";
import ExternalLink from "@lucide/svelte/icons/external-link";
import { untrack } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import { Textarea } from "#lib/components/ui/textarea/index.js";
import {
  GRADUATE_ACADEMIC_PORTAL_URL,
  UNDERGRADUATE_ACADEMIC_PORTAL_URL,
} from "@/features/subscriptions/lib/academic-portals";
import SubscriptionReview from "@/features/workspace/components/SubscriptionReview.svelte";
import SubscriptionSaveNotice from "@/features/workspace/components/SubscriptionSaveNotice.svelte";
import {
  SubscriptionDraft,
  type SubscriptionSave,
} from "@/features/workspace/lib/subscription-draft.svelte";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { formatMessage } from "@/shared/lib/format-message";
import type { WelcomePageData } from "./welcome-component-types";

let { data }: { data: Extract<WelcomePageData, { step: "subscriptions" }> } =
  $props();

const { subscriptions: copy, welcome } = $derived(data.copy);
const bulk = $derived(copy.bulkImport);
const semesters = $derived(
  data.semesters.map(({ id, nameCn }) => ({
    value: String(id),
    label: formatSemesterName(data.locale, nameCn),
  })),
);
let semesterId = $state(untrack(() => String(data.defaultSemesterId ?? "")));
let subscribed = $derived(new Set(data.subscribedSectionIds));
const draft = new SubscriptionDraft(() => ({
  mode: "bulk",
  copy,
  locale: data.locale,
  semesterId,
  subscribed,
}));

function focusResult(element: HTMLElement) {
  element.focus();
}

function find(event: SubmitEvent) {
  event.preventDefault();
  if (draft.matches || !draft.canSearch) return;
  void draft.find();
}

function saved(save: SubscriptionSave) {
  subscribed = new Set([...subscribed, ...save.matchedSectionIds]);
  draft.showResult(save);
}
</script>

<section class="grid min-w-0 grid-cols-1 gap-5">
  <div class="flex flex-wrap items-center gap-x-5 gap-y-1">
    {#each [
      [UNDERGRADUATE_ACADEMIC_PORTAL_URL, welcome.subscriptionsUndergraduatePortal],
      [GRADUATE_ACADEMIC_PORTAL_URL, welcome.subscriptionsGraduatePortal],
    ] as [href, label] (href)}
      <a
        {href}
        class="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-medium wrap-anywhere text-primary-text underline-offset-4 hover:underline md:min-h-8"
        target="_blank"
        rel="noreferrer"
      >
        {label}
        <ExternalLink class="size-3.5 shrink-0" aria-hidden="true" />
      </a>
    {/each}
  </div>

  <SubscriptionSaveNotice {draft} />

  <form class="grid min-w-0 grid-cols-1 gap-4" onsubmit={find}>
    <Field.Group class="gap-4">
      <Field.Field for="welcome-semester" label={bulk.semesterLabel}>
        <NativeSelect.Root
          id="welcome-semester"
          class="w-full"
          bind:value={semesterId}
          onchange={draft.clear}
          disabled={draft.saving}
          options={semesters}
          emptyLabel={bulk.semesterPlaceholder}
        />
      </Field.Field>
      <Field.Field for="welcome-codes" label={bulk.sectionCodesLabel}>
        <Textarea
          id="welcome-codes"
          bind:value={draft.text}
          oninput={draft.clear}
          disabled={draft.saving}
          placeholder={bulk.placeholder}
          aria-describedby="welcome-codes-hint"
          rows={4}
        />
        <Field.Description id="welcome-codes-hint">{welcome.nextStepsPasteHint}</Field.Description>
      </Field.Field>
    </Field.Group>

    {#if draft.matches}
      <section class="grid min-w-0 gap-3 border-t pt-4">
        <h2 class="scroll-mt-20 font-semibold" tabindex="-1" {@attach focusResult}>
          {formatMessage(bulk.matchedSummary, {
            matched: draft.matches.sections.length,
            unmatched: draft.matches.unmatchedCodes.length,
          })}
        </h2>
        <SubscriptionReview {draft} showSelection />
      </section>
    {/if}
    {#if draft.error}
      <Field.Error>{draft.error}</Field.Error>
    {/if}
    {#if draft.matches}
      {#if draft.matches.sections.length}
        <Button
          type="button"
          loading={draft.saving}
          class="text-balance whitespace-normal"
          disabled={draft.saving || !draft.selection.length}
          onclick={() => draft.subscribe(saved)}
        >
          {draft.saving ? copy.quickAdd.subscribing : draft.actionLabel}
        </Button>
      {/if}
    {:else}
      <Button type="submit" class="text-balance whitespace-normal" loading={draft.searching} disabled={!draft.canSearch}>
        {draft.searching ? bulk.matching : bulk.matchButton}
      </Button>
    {/if}
  </form>

  <footer class="flex flex-wrap items-center justify-between gap-2">
    <Button class="max-w-full text-balance whitespace-normal" icon={ArrowLeft} href={data.callbackUrl} variant="ghost" disabled={draft.saving}>{welcome.exitSetup}</Button>
    <Button class="ms-auto max-w-full text-balance whitespace-normal" href={data.nextUrl} variant="secondary" disabled={draft.saving}>
      {draft.result ? welcome.continue : welcome.skipForNow}
      <ArrowRight data-icon="inline-end" />
    </Button>
  </footer>
</section>
