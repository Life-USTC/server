<script lang="ts">
import { onDestroy } from "svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Dialog from "#lib/components/ui/dialog/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import { formatMessage } from "@/shared/lib/format-message";
import { loadSectionHomeworkAuditLogs } from "../lib/homeworks";
import type {
  SectionDetailCopy,
  SectionDetailSection,
  SectionHomework,
} from "../lib/section-detail-controller-types";

let {
  copy,
  fmtDateTime,
  homeworks,
  section,
  setOpen,
}: {
  copy: SectionDetailCopy;
  fmtDateTime: (value: string) => string;
  homeworks: SectionHomework[];
  section: SectionDetailSection;
  setOpen: (open: boolean) => void;
} = $props();

const labels = $derived(copy.homeworks);
const actionLabels = $derived({
  created: labels.auditCreated,
  updated: labels.auditUpdated,
  deleted: labels.auditDeleted,
});
const titles = $derived(
  new Map(homeworks.map((item) => [item.id, item.title])),
);

const lifetime = new AbortController();
onDestroy(() => lifetime.abort());

function load() {
  return loadSectionHomeworkAuditLogs(section.id, lifetime.signal);
}
let history = $state.raw(load());
let content = $state<HTMLElement | null>(null);

function retry() {
  content?.focus({ preventScroll: true });
  history = load();
}
</script>

<Dialog.Root open={true} onOpenChange={setOpen}>
  <Dialog.Content
    bind:ref={content}
    initialFocus="content"
    class="dialog-reflow max-w-full grid-rows-[auto_minmax(0,1fr)] gap-3 sm:max-w-xl"
    closeLabel={copy.sectionDetail.close}
  >
    <Dialog.Header
      heading={labels.auditTitle}
      description={[copy.sectionDetail.summaryHomework, section.code].join(" · ")}
    />
    {#await history}
      <p role="status" class="record-meta flex items-center gap-2 self-start py-3">
        <Spinner aria-hidden="true" />{labels.auditLoading}
      </p>
    {:then logs}
      {#if logs.length}
        <ScrollArea class="min-h-0 min-w-0" viewportLabel={labels.auditTitle}>
          <Item.Group rows role="list" class="pe-3">
            {#each logs as log (log.id)}
              {@const currentTitle = log.action !== "deleted" && log.homeworkId ? titles.get(log.homeworkId) : undefined}
              <Item.Root role="listitem" class="min-w-0 px-0">
                <Item.Content class="min-w-0 wrap-anywhere">
                  <div class="record-meta flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge variant={log.action === "deleted" ? "destructive" : "secondary"}>
                      {actionLabels[log.action]}
                    </Badge>
                    <span>{formatMessage(labels.auditMeta, {
                      name: log.actor?.name ?? log.actor?.username ?? copy.common.unknown,
                      date: fmtDateTime(log.createdAt),
                    })}</span>
                  </div>
                  {#if log.titleSnapshot}
                    <Item.Title class="block w-full line-clamp-none">{log.titleSnapshot}</Item.Title>
                  {:else if currentTitle}
                    <Item.Title class="block w-full line-clamp-none">
                      <span class="record-meta me-1 font-normal">{labels.auditCurrentTitle}</span>
                      <span>{currentTitle}</span>
                    </Item.Title>
                  {/if}
                </Item.Content>
              </Item.Root>
            {/each}
          </Item.Group>
        </ScrollArea>
      {:else}
        <EmptyState description={labels.auditEmpty} />
      {/if}
    {:catch}
      <Alert.Message variant="destructive" class="self-start" heading={labels.auditLoadFailed}>
        <Button variant="outline" class="mt-2" onclick={retry}>{copy.comments.retry}</Button>
      </Alert.Message>
    {/await}
  </Dialog.Content>
</Dialog.Root>
