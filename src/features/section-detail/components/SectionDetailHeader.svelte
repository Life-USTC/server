<script lang="ts">
import PageHeader from "#lib/components/PageHeader.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import * as Alert from "#lib/components/ui/alert/index.js";
import { modelIcons } from "#lib/model-icons.js";
import {
  catalogLocalizedDisplayName,
  catalogPrimaryName,
} from "@/features/catalog/lib/catalog-list-display";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type { SectionDetailTeacher } from "@/features/section-detail/lib/section-detail-controller-types";
import type { SectionSubscriptionCopy } from "@/features/section-detail/server/section-detail-page-copy";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { page } from "$app/state";
import SectionDetailPrimaryActions from "./SectionDetailPrimaryActions.svelte";

type SectionHeaderCopy = {
  subscriptions: SectionSubscriptionCopy;
  teachers: string;
  otherSections: string;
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
  otherCourseSectionCount: number;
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
  courseSecondaryName,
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
  courseSecondaryName: string;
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
const TeacherIcon = modelIcons.teacher;
</script>

<PageHeader
  title={courseName}
  titleClass={hasCourseName ? "[overflow-wrap:anywhere]" : "font-mono [overflow-wrap:anywhere]"}
  description={courseSecondaryName}
  actionsClass={inlineMobileAction ? "ms-auto w-full justify-end self-start min-[24rem]:w-auto sm:self-center" : "hidden self-center md:flex"}
  class="gap-1 [&>div:empty]:hidden [&_h1+p]:text-sm"
  density="detail"
>
  {#snippet belowTitle()}
    <div id={section.teachers.length <= 3 ? "teachers" : undefined} data-detail-identity class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm leading-6 text-muted-foreground">
      {#if section.semester?.nameCn}<span>{formatSemesterName(locale, section.semester.nameCn)}</span>{/if}
      {#if section.teachers.length > 3}
        <a class="inline-flex min-h-6 items-baseline gap-1 underline-offset-4 hover:underline" href={`/catalog/sections/${section.jwId}#teachers`}>
          <TeacherIcon aria-hidden="true" class="size-4 shrink-0 self-center" />
          <span class="whitespace-nowrap">{`${sectionCopy.teachers} (${section.teachers.length})`}</span>
        </a>
      {:else}
        {#each section.teachers as teacher (teacher.id)}
          {@const details = [catalogPrimaryName(teacher.teacherTitle), catalogPrimaryName(teacher.department)].filter(Boolean).join(" · ")}
          <span class="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5 [overflow-wrap:anywhere]">
            <a class="inline-flex min-h-6 min-w-6 items-baseline gap-1 text-primary-text underline underline-offset-4" href={`/catalog/teachers/${teacher.id}`}><TeacherIcon aria-hidden="true" class="size-4 shrink-0 self-center" /><span class="[overflow-wrap:anywhere]">{catalogLocalizedDisplayName(teacher, locale)}</span></a>
            {#if details}<span class="text-xs">{details}</span>{/if}
          </span>
        {/each}
      {/if}
      <a class="inline-flex min-h-6 items-baseline text-primary-text underline underline-offset-4" href={`/catalog/courses/${section.course.jwId}`}>{shellCopy().shell.detailNavigation.relatedCourse}</a>
      {#if section.otherCourseSectionCount > 0}
        <a class="inline-flex min-h-6 items-baseline text-primary-text underline underline-offset-4" href={`/catalog/courses/${section.course.jwId}/sections`}>{sectionCopy.otherSections}</a>
      {/if}
      {#if hasCourseName}<span class="font-mono" data-slot="catalog-code">{section.code}</span>{/if}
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
