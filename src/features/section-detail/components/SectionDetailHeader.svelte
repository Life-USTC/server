<script lang="ts">
import TeacherIcon from "@lucide/svelte/icons/user-round";
import PageHeader from "#lib/components/PageHeader.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import {
  type CatalogNamed,
  catalogLocalizedDisplayName,
} from "@/features/catalog/lib/catalog-list-display";
import type { SectionSubscriptionCopy } from "@/features/section-detail/server/section-detail-page-copy";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { page } from "$app/state";
import SectionDetailPrimaryActions from "./SectionDetailPrimaryActions.svelte";

type SectionHeaderCopy = {
  subscriptions: SectionSubscriptionCopy;
  teachers: string;
  addToCalendar: string;
  historicalSectionDescription: string;
  historicalSectionLabel: string;
  subscribeLabel: string;
  subscribeSuccess: string;
  unsubscribeLabel: string;
  unsubscribing: string;
};

type SectionHeaderSection = {
  jwId: string | number;
  code: string;
  teachers?: (CatalogNamed & { id: string | number })[];
  semester?: { nameCn?: string | null } | null;
  retiredAt?: string | Date | null;
};

type SectionHeaderViewer = {
  isSubscribed?: boolean;
  subscriptionKind?: "regular" | "auditor" | "teaching_assistant";
};

let {
  courseName,
  courseSecondaryName,
  formError,
  inlineMobileAction,
  onOpenCalendar,
  onOpenSubscribe,
  section,
  sectionCopy,
  viewer,
}: {
  courseName: string;
  courseSecondaryName: string;
  formError: string | null | undefined;
  inlineMobileAction: boolean;
  onOpenCalendar: () => void;
  onOpenSubscribe: () => void;
  section: SectionHeaderSection;
  sectionCopy: SectionHeaderCopy;
  viewer: SectionHeaderViewer;
} = $props();
const locale = $derived(page.data.locale === "en-us" ? "en-us" : "zh-cn");
const hasCourseName = $derived(courseName !== section.code);
const subscriptionsCopy = $derived(sectionCopy.subscriptions);
</script>

<PageHeader
  title={courseName}
  titleClass={hasCourseName ? "[overflow-wrap:anywhere]" : "font-mono [overflow-wrap:anywhere]"}
  description={courseSecondaryName}
  actionsClass={inlineMobileAction ? "w-auto self-start sm:self-center" : "hidden self-center md:flex"}
  class="gap-1 [&>div:empty]:hidden [&_h1+p]:text-sm"
  density="detail"
>
  {#snippet belowTitle()}
    <div data-detail-identity class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm leading-6 text-muted-foreground">
      {#if section.semester?.nameCn}<span>{formatSemesterName(locale, section.semester.nameCn)}</span>{/if}
      {#if (section.teachers?.length ?? 0) > 3}
        <a class="inline-flex min-h-6 items-baseline gap-1 underline-offset-4 hover:underline" href={`/catalog/sections/${section.jwId}#teachers`}>
          <TeacherIcon aria-hidden="true" class="size-4 shrink-0 self-center" />
          <span class="whitespace-nowrap">{`${sectionCopy.teachers} (${section.teachers?.length})`}</span>
        </a>
      {:else}
        {#each section.teachers ?? [] as teacher (teacher.id)}
          <a class="inline-flex min-h-6 min-w-6 items-baseline gap-1 text-primary-text underline underline-offset-4" href={`/catalog/teachers/${teacher.id}`}><TeacherIcon aria-hidden="true" class="size-4 shrink-0 self-center" /><span class="[overflow-wrap:anywhere]">{catalogLocalizedDisplayName(teacher, locale)}</span></a>
        {/each}
      {/if}
      {#if hasCourseName}<span class="font-mono" data-slot="catalog-code">{section.code}</span>{/if}
    </div>
  {/snippet}
  {#snippet actions()}
    <SectionDetailPrimaryActions
      onOpenCalendar={onOpenCalendar}
      onOpenSubscribe={onOpenSubscribe}
      retired={section.retiredAt != null}
      {sectionCopy}
      {viewer}
    />
  {/snippet}
  {#snippet after()}
    {#if viewer.isSubscribed && viewer.subscriptionKind}
      <section class="flex flex-wrap items-center gap-2 text-sm" aria-label={subscriptionsCopy.mySubscription}>
        <span>{subscriptionsCopy.mySubscription}: {subscriptionsCopy.kindEditor[viewer.subscriptionKind]}</span>
        <a class="underline underline-offset-4" href="/workspace/subscriptions">{subscriptionsCopy.manageSubscription}</a>
      </section>
    {/if}
    {#if section.retiredAt != null || formError}
      <div class="grid gap-4">
        {#if section.retiredAt != null}
          <Alert.Message heading={sectionCopy.historicalSectionLabel}>
            {sectionCopy.historicalSectionDescription}
          </Alert.Message>
        {/if}

        {#if formError}
          <Alert.Message variant="destructive">{formError}</Alert.Message>
        {/if}
      </div>
    {/if}
  {/snippet}
</PageHeader>
