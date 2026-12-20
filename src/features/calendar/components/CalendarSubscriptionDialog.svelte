<script lang="ts" module>
export type CalendarSubscriptionCopy = {
  calendarCopyFailed: string;
  calendarSheetDescription: string;
  calendarSheetTitle: string;
  close?: string;
  copied: string;
  copyToClipboard: string;
  learnMoreAboutICalendar: string;
  viewAllSubscriptions: string;
};

export type CalendarSubscriptionUrl = {
  description?: string;
  id: string;
  label: string;
  missingLabel?: string;
  value: string;
  warning?: string;
};
</script>

<script lang="ts">
import CalendarDaysIcon from "@lucide/svelte/icons/calendar-days";
import { createCopyFeedback } from "#lib/browser/copy-feedback.svelte.js";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import { savedSectionsPath } from "@/lib/navigation/directory";
import CalendarSubscriptionUrlRow from "./CalendarSubscriptionUrlRow.svelte";

const ICAL_SUBSCRIBE_GUIDE_HREF =
  "https://support.apple.com/guide/calendar/subscribe-to-calendars-icl1022/mac";

let {
  copy,
  isOpen,
  onOpenChange,
  personalScope,
  showSubscriptionsLink = true,
  urls,
}: {
  copy: CalendarSubscriptionCopy;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  personalScope?: { label: string; description: string; linkLabel: string };
  showSubscriptionsLink?: boolean;
  urls: CalendarSubscriptionUrl[];
} = $props();

let scope = $state<"single" | "all">("single");
const clipboard = createCopyFeedback();

function setOpen(open: boolean) {
  if (!open) {
    clipboard.reset();
    scope = "single";
  }
  onOpenChange(open);
}

const titleId = "calendar-subscription-title";
</script>

<Dialog.Root open={isOpen} onOpenChange={setOpen}>
  <Dialog.Content class="sm:max-w-xl" aria-labelledby={titleId}>
    <Dialog.Header>
      <Dialog.Title id={titleId} class="flex items-center gap-2"><CalendarDaysIcon aria-hidden="true" class="size-5" />{copy.calendarSheetTitle}</Dialog.Title>
      <Dialog.Description>
        {scope === "all" && personalScope ? personalScope.description : copy.calendarSheetDescription}
        <a
          class="text-primary-text underline underline-offset-4"
          href={ICAL_SUBSCRIBE_GUIDE_HREF}
          rel="noopener noreferrer"
          target="_blank"
        >
          {copy.learnMoreAboutICalendar}
        </a>
      </Dialog.Description>
    </Dialog.Header>
    {#if personalScope}
      <fieldset class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" aria-label={copy.calendarSheetTitle}>
        {#each [["single", urls[0]?.label], ["all", personalScope.label]] as [value, label] (value)}
          <label class="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md px-2 text-sm has-checked:bg-background has-checked:font-medium has-checked:shadow-sm">
            <input type="radio" name="calendar-scope" bind:group={scope} {value} onchange={clipboard.reset} />{label}
          </label>
        {/each}
      </fieldset>
    {/if}
    <section class="grid min-w-0 gap-4 rounded-xl border p-4">
      {#if scope === "all" && personalScope}
        <a class="text-sm underline underline-offset-4" href={`${savedSectionsPath}&calendarLink=1`}>{personalScope.linkLabel}</a>
      {:else}
        {#each urls as url (url.id)}
          <CalendarSubscriptionUrlRow
            {...url}
            buttonLabel={copy.copyToClipboard}
            onCopy={() => clipboard.copy(url.id, url.value, copy.copied)}
          />
          {#if clipboard.failedKey === url.id}
            <Alert.Message variant="destructive">{copy.calendarCopyFailed}</Alert.Message>
          {/if}
        {/each}
      {/if}
      {#if showSubscriptionsLink}
        <Button class="w-fit" href={savedSectionsPath} variant="link">
          {copy.viewAllSubscriptions}
        </Button>
      {/if}
    </section>
    <div data-slot="dialog-footer">
      <Button onclick={() => setOpen(false)}>{copy.close ?? ""}</Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
