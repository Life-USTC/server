<script lang="ts">
import type { Snippet } from "svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Separator } from "#lib/components/ui/separator/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import type { SectionDetailPageData } from "@/features/section-detail/lib/section-detail-controller-helpers";
import type { SectionDetailSection } from "@/features/section-detail/lib/section-detail-controller-types";
import { sectionDetailTabs } from "@/features/section-detail/lib/section-detail-tab";
import {
  activeDetailTab,
  detailTabHref,
} from "@/lib/components/shell/detail-navigation";
import { page } from "$app/state";
import SectionDetailHeader from "./SectionDetailHeader.svelte";
import SectionDetailPrimaryActions from "./SectionDetailPrimaryActions.svelte";
import type { SectionDetailMainContentProps } from "./section-detail-dialog-types";
export let content: Snippet<[typeof pageContent]>;

export let canWriteHomework: boolean;
export let commentTargets: SectionDetailMainContentProps["commentTargets"];
export let commonCopy: SectionDetailMainContentProps["commonCopy"];
export let courseName: string;
export let courseSecondaryName: string;
export let data: SectionDetailPageData;
export let displaySection: SectionDetailSection;
export let descriptionData: SectionDetailPageData["descriptionData"];
export let formError: string | null | undefined;
export let fmtDate: SectionDetailMainContentProps["fmtDate"];
export let fmtDateTime: SectionDetailMainContentProps["fmtDateTime"];
export let homeworkCopy: SectionDetailMainContentProps["homeworkCopy"];
export let homeworks: SectionDetailMainContentProps["homeworks"];
export let notAvailable: string;
export let openCalendarDialog: SectionDetailMainContentProps["openCalendarDialog"];
export let openHomeworkAuditDialog: () => void;
export let openCreateHomeworkDialog: SectionDetailMainContentProps["openCreateHomeworkDialog"];
export let openSubscribeDialog: () => void;
export let periodDetailRows: SectionDetailMainContentProps["periodDetailRows"];
export let primaryName: SectionDetailMainContentProps["primaryName"];
export let roomMapCopy: SectionDetailMainContentProps["roomMapCopy"];
export let sectionCalendarEvents: SectionDetailMainContentProps["sectionCalendarEvents"];
export let sectionCopy: SectionDetailMainContentProps["sectionCopy"];
export let setSelectedHomework: SectionDetailMainContentProps["setSelectedHomework"];
export let retryStreamPanels: () => void;
export let streamError: string | null;
export let streamLoading: boolean;
export let teacherName: SectionDetailMainContentProps["teacherName"];
export let viewer: SectionDetailMainContentProps["viewer"];
export let yesNo: SectionDetailMainContentProps["yesNo"];

$: inlineMobileAction = !(viewer.isAuthenticated ?? viewer.signedIn === true);
$: sectionExamEvents = sectionCalendarEvents
  .filter((event) => event.kind === "exam")
  .sort(
    (a, b) =>
      Number(Boolean(a.dateKey && a.dateKey < data.todayCalendarKey)) -
      Number(Boolean(b.dateKey && b.dateKey < data.todayCalendarKey)),
  );
$: pageContent = {
  data,
  descriptionData,
  sectionCopy,
  openCalendarDialog,
  roomMapCopy,
  sectionCalendarEvents,
  sectionExamEvents,
  streamLoading,
  streamError,
  retryStreamPanels,
  fmtDate,
  fmtDateTime,
  viewer,
  canWriteHomework,
  openHomeworkAuditDialog,
  openCreateHomeworkDialog,
  homeworkCopy,
  homeworks,
  setSelectedHomework,
  commentTargets,
  commonCopy,
  notAvailable,
  periodDetailRows,
  primaryName,
  displaySection,
  teacherName,
  yesNo,
};
</script>

<div class="grid flex-1 grid-rows-[auto_minmax(0,1fr)_auto] bg-card lg:h-full lg:min-h-0 lg:grid-rows-[auto_minmax(0,1fr)]">
  <div class="page-top-inset detail-frame-gutter border-b bg-card" >
    <div class="page-frame page-frame-content">
      <SectionDetailHeader
        courseName={courseName}
        courseSecondaryName={courseSecondaryName}
        formError={formError}
        onOpenCalendar={openCalendarDialog}
        onOpenSubscribe={openSubscribeDialog}
        section={displaySection}
        sectionCopy={sectionCopy}
        viewer={viewer}
        {inlineMobileAction}

      />
    </div>
    <nav aria-label={sectionCopy.teachingSection} class="page-frame page-frame-content grid auto-cols-fr grid-flow-col border-t lg:hidden">
      {#each sectionDetailTabs as tab (tab)}
        <a
          aria-current={activeDetailTab("section", page.url) === tab ? "location" : undefined}
          class="flex min-h-11 min-w-0 items-center justify-center border-b-2 border-transparent px-1 text-center text-sm font-medium text-muted-foreground hover:bg-muted/50 aria-[current=location]:border-primary-text aria-[current=location]:font-semibold aria-[current=location]:text-primary-text"
          href={detailTabHref("section", `/catalog/sections/${displaySection.jwId}`, tab, page.url.search)}
        >{sectionCopy.routeTabs[tab]}</a>
      {/each}
    </nav>
  </div>

  <div
    class="detail-frame-gutter @container/detail min-w-0 min-h-0 overflow-x-clip py-4 lg:overflow-x-hidden lg:overflow-y-auto"
    aria-busy={streamLoading}
    data-detail-scroll-container
  >

    {#if streamLoading}
      <div
        class="page-frame page-frame-content text-muted-foreground flex items-center justify-center gap-2 px-2 py-6 text-sm"
        role="status"
      >
        <Spinner class="size-4 shrink-0" />
        <span>{data.locale === "zh-cn" ? "加载中..." : "Loading..."}</span>
      </div>
    {/if}

    {#if streamError}
      <Alert.Root class="page-frame page-frame-content mb-6" role="alert" variant="destructive">
        <Alert.Title>{streamError}</Alert.Title>
        <Alert.Description class="flex flex-wrap items-center gap-3">
          <span>{sectionCopy.pleaseRetry}</span>
          <Button
            size="sm"
            variant="outline"
            onclick={retryStreamPanels}
          >
            {sectionCopy.pleaseRetry}
          </Button>
        </Alert.Description>
      </Alert.Root>
    {/if}

    <div class="page-frame page-frame-content min-w-0" data-detail-reading-stream>
      {@render content(pageContent)}
    </div>
  </div>

  {#if !inlineMobileAction}
  <div
    class="sticky bottom-0 z-10 bg-background md:hidden"

  >
    <Separator />
    <div class="detail-frame-gutter py-3">
      <SectionDetailPrimaryActions
        onOpenCalendar={openCalendarDialog}
        onOpenSubscribe={openSubscribeDialog}
        retired={data.section.retiredAt != null}
        sectionCopy={sectionCopy}
        stretched
        viewer={viewer}

      />
    </div>
  </div>
  {/if}
</div>
