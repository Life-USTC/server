<script lang="ts">
import PageHeader from "#lib/components/PageHeader.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import * as Alert from "#lib/components/ui/alert/index.js";
import { sectionTeacherPreview } from "@/features/catalog/lib/catalog-list-display";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type { SectionDetailTeacher } from "@/features/section-detail/lib/section-detail-controller-types";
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
  course: { jwId: number | string };
  jwId: string | number;
  code: string;
  teachers: SectionDetailTeacher[];
  semester?: { nameCn?: string | null } | null;
  retiredAt?: string | Date | null;
};

type SectionHeaderViewer = {
  isSubscribed?: boolean;
  subscriptionKind?: "regular" | "auditor" | "teaching_assistant";
};

let {
  courseName,
  formError,
  inlineMobileAction,
  onOpenCalendar,
  onOpenSubscribe,
  onFavoriteChange,
  section,
  sectionCopy,
  viewer,
}: {
  courseName: string;
  formError: string | null | undefined;
  inlineMobileAction: boolean;
  onOpenCalendar: () => void;
  onOpenSubscribe: () => void;
  onFavoriteChange: (saved: boolean) => void;
  section: SectionHeaderSection;
  sectionCopy: SectionHeaderCopy;
  viewer: SectionHeaderViewer;
} = $props();
const locale = $derived(page.data.locale === "en-us" ? "en-us" : "zh-cn");
const hasCourseName = $derived(courseName !== section.code);
const shellCopy = getShellCopy();
</script>

<PageHeader
  title={courseName}
  titleClass={hasCourseName ? "[overflow-wrap:anywhere]" : "font-mono [overflow-wrap:anywhere]"}
  actionsClass={inlineMobileAction ? "ms-auto w-full justify-end self-start min-[24rem]:w-auto sm:self-center" : "hidden self-center md:flex"}
  class="gap-1 [&>div:empty]:hidden max-[24rem]:[&>div]:gap-y-1"
  density="detail"
>
  {#snippet belowTitle()}
    <div data-detail-identity class="mt-1 flex flex-wrap items-center gap-x-3 text-sm leading-6 text-muted-foreground">
      {#if hasCourseName}
        <a class="font-mono tabular-nums hover:text-primary-text hover:underline focus-visible:underline" title={shellCopy().shell.detailNavigation.relatedCourse} aria-label={shellCopy().shell.detailNavigation.relatedCourse + " " + section.code} data-slot="catalog-code" href={`/catalog/courses/${section.course.jwId}`}>{section.code}</a>
      {/if}
      {#if section.semester?.nameCn}<span>{formatSemesterName(locale, section.semester.nameCn)}</span>{/if}
      {#if section.teachers.length}
        <a title={sectionCopy.teachers} class="min-w-0 text-primary-text hover:underline [overflow-wrap:anywhere]" href={`/catalog/sections/${section.jwId}?panel=info#teachers`}>
          {sectionTeacherPreview(section.teachers, locale)}
        </a>
      {/if}
    </div>
  {/snippet}
  {#snippet actions()}
    {#if section.retiredAt == null || viewer.isSubscribed}
      <SaveButton type="section" id={section.jwId} name={courseName} onchange={onFavoriteChange} />
    {/if}
    <SectionDetailPrimaryActions
      onOpenCalendar={onOpenCalendar}
      onOpenSubscribe={onOpenSubscribe}
      retired={section.retiredAt != null}
      {sectionCopy}
      {viewer}
    />
  {/snippet}
  {#snippet after()}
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
