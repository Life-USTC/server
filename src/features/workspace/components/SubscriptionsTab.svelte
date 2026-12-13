<script lang="ts">
import BulkImportConfirmDialog from "@/features/subscriptions/components/BulkImportConfirmDialog.svelte";
import BulkImportDialog from "@/features/subscriptions/components/BulkImportDialog.svelte";
import type { BulkImportSectionView } from "@/features/subscriptions/components/bulk-import-types";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import SubscriptionsList from "./SubscriptionsList.svelte";
import SubscriptionsQuickAddDialog from "./SubscriptionsQuickAddDialog.svelte";
import SubscriptionsStatusAlerts from "./SubscriptionsStatusAlerts.svelte";
import SubscriptionsTabToolbar from "./SubscriptionsTabToolbar.svelte";
import type { WorkspaceSubscriptionsTabProps } from "./subscription-tab-types";

let {
  workspaceCopy,
  sectionCopy,
  subscriptionsCopy,
  signedData,
  formatMessage,
  namePrimary,
  nameSecondary,
  removeSubscribedSection,
  removingSectionId,
  subscriptionActionError,
  searchQuickAddSections,
  subscribeQuickAddSections,
  openBulkImportDialog,
  resetBulkImport,
  isBulkImportOpen = $bindable(),
  isConfirmImportOpen = $bindable(),
  bulkImportSemesterId = $bindable(),
  bulkImportText = $bindable(),
  bulkImportMessage,
  bulkImportError,
  canMatchImportSections,
  matchImportSections,
  isMatchingSections,
  matchedSections,
  unmatchedSectionCodes,
  selectedImportSectionIdSet,
  toggleImportSectionSelection,
  confirmImportSections,
  isImportingSections,
}: WorkspaceSubscriptionsTabProps = $props();

let isQuickAddOpen = $state(false);

function openQuickAddDialog() {
  isQuickAddOpen = true;
}

function setBulkImportOpen(open: boolean) {
  if (!open) resetBulkImport();
  isBulkImportOpen = open;
}

function setImportSectionSelection(sectionId: number, checked: boolean) {
  if (selectedImportSectionIdSet.has(sectionId) !== checked) {
    toggleImportSectionSelection(sectionId);
  }
}

const bulkImportSections = $derived(
  matchedSections.map<BulkImportSectionView>((section) => ({
    campusName: section.campus ? namePrimary(section.campus) : undefined,
    code: section.code,
    courseName: namePrimary(section.course),
    courseSecondaryName: nameSecondary(section.course),
    id: section.id,
    semesterName: section.semester
      ? formatSemesterName(signedData.locale, namePrimary(section.semester))
      : undefined,
    teacherNames: section.teachers.map(namePrimary).filter(Boolean).join(", "),
  })),
);
</script>

<section class="grid gap-4">
  <SubscriptionsTabToolbar
    calendarSubscriptionUrl={signedData.calendarSubscriptionUrl ?? null}
    calendarLinkState={signedData.calendarLinkState}
    showSubscriptionActions={signedData.subscriptions.subscriptions.length > 0}
    {openBulkImportDialog}
    {openQuickAddDialog}
    {sectionCopy}
    {subscriptionsCopy}
  />

  <SubscriptionsStatusAlerts
    {bulkImportError}
    {bulkImportMessage}
    {subscriptionActionError}
  />

  <SubscriptionsList
    {workspaceCopy}
    {formatMessage}
    {removeSubscribedSection}
    {removingSectionId}
    {sectionCopy}
    subscriptions={signedData.subscriptions.subscriptions}
    {subscriptionsCopy}
    {openBulkImportDialog}
    {openQuickAddDialog}
  />

  <SubscriptionsQuickAddDialog
    bind:open={isQuickAddOpen}
    {formatMessage}
    {namePrimary}
    {searchQuickAddSections}
    {subscribeQuickAddSections}
    {signedData}
    {subscriptionsCopy}
  />

  <BulkImportDialog
    canMatch={canMatchImportSections}
    copy={subscriptionsCopy.bulkImport}
    error={bulkImportError}
    bind:importText={bulkImportText}
    importMessage={bulkImportMessage}
    isMatching={isMatchingSections}
    isOpen={isBulkImportOpen}
    match={matchImportSections}
    onOpenChange={setBulkImportOpen}
    bind:semesterId={bulkImportSemesterId}
    semesterOptions={signedData.subscriptions.semesters.map((semester) => ({
      label: formatSemesterName(signedData.locale, semester.nameCn),
      value: String(semester.id),
    }))}
  />

  <BulkImportConfirmDialog
    copy={subscriptionsCopy.bulkImport}
    {formatMessage}
    importError={bulkImportError}
    isImporting={isImportingSections}
    isOpen={isConfirmImportOpen}
    matchedSections={bulkImportSections}
    onConfirm={confirmImportSections}
    onOpenChange={(open) => { isConfirmImportOpen = open; }}
    selectedSectionIdSet={selectedImportSectionIdSet}
    setSectionSelection={setImportSectionSelection}
    unmatchedCodes={unmatchedSectionCodes}
  />
</section>
