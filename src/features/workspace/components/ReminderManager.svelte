<script lang="ts">
import { AlertDialogClose } from "@ui-sdk/svelte/alert-dialog";
import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy, tick } from "svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
import { Button, buttonVariants } from "#lib/components/ui/button/index.js";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  type Reminder,
  type ReminderDraft,
  type ReminderEdit,
  reminderDeletedSchema,
  reminderMediaType,
  reminderSchema,
} from "@/lib/api/schemas/workspace-reminders";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import { invalidateAll } from "$app/navigation";
import ReminderEditor from "./ReminderEditor.svelte";

interface Props {
  userId: string;
  locale: string;
  copy: AppPageCopy["inbox"]["reminders"];
  items: Reminder[];
  inbox: boolean;
  qq: boolean;
}

let { userId, locale, copy, items, inbox, qq }: Props = $props();
let editor = $state.raw<Reminder | null | undefined>(undefined);
let saving = $state(false);
let error = $state("");
let destroyed = false;
let returnTarget: HTMLElement | null = null;
onDestroy(() => {
  destroyed = true;
});

function nextTime(rule: Reminder) {
  if (rule.paused) return copy.paused;
  if (!rule.nextAt) return copy.ended;
  try {
    return `${copy.next} · ${new Intl.DateTimeFormat(locale, { timeZone: rule.timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(rule.nextAt))}`;
  } catch {
    // A browser may have an older copy of the IANA time zone database.
    return `${copy.next} · ${rule.nextAt}`;
  }
}

function edit(rule: Reminder | null, target: HTMLElement) {
  error = "";
  returnTarget = target;
  editor = rule;
}

async function restoreFocus(target: HTMLElement | null) {
  await tick();
  if (!destroyed && document.activeElement === document.body) {
    (target?.isConnected
      ? target
      : document.getElementById("add-reminder")
    )?.focus();
  }
}

function close() {
  error = "";
  editor = undefined;
  void restoreFocus(returnTarget);
}

async function write(
  id: number | undefined,
  input: ReminderDraft | ReminderEdit | number,
) {
  if (saving) return;
  const removing = typeof input === "number";
  const target =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  saving = true;
  error = "";
  try {
    const path = id
      ? `/api/workspace/reminders/${id}`
      : "/api/workspace/reminders";
    const result = await fetch(removing ? `${path}?version=${input}` : path, {
      method: removing ? "DELETE" : id ? "PUT" : "POST",
      headers: {
        ...viewerHeaders(userId),
        Accept: reminderMediaType,
        ...(!removing && { "Content-Type": reminderMediaType }),
      },
      body: removing ? undefined : JSON.stringify(input),
    });
    if (destroyed) return;
    if (!result.ok) {
      error =
        result.status === 409 || result.status === 404
          ? copy.stale
          : result.status === 400
            ? copy.invalid
            : copy.error;
      return;
    }
    const row = (removing ? reminderDeletedSchema : reminderSchema).parse(
      await result.json(),
    );
    if ((id && row.id !== id) || ("success" in row && !row.success))
      throw new Error("Unexpected reminder response");
    if (destroyed) return;
    await invalidateAll();
    if (destroyed) return;
    toast.success(removing ? copy.deleted : copy.ok);
    if (editor !== undefined) close();
  } catch {
    if (!destroyed) error = copy.error;
  } finally {
    saving = false;
    if (!removing) void restoreFocus(target);
  }
}

function toggle(rule: Reminder) {
  const {
    text,
    frequency,
    weekday,
    cronExpression,
    timeOfDay,
    timezone,
    endDate,
    paused,
    version,
  } = rule;
  void write(rule.id, {
    text,
    frequency,
    weekday,
    cronExpression,
    timeOfDay,
    timezone,
    endDate,
    paused: !paused,
    version,
  });
}
</script>

<section class="grid min-w-0 gap-4" aria-label={copy.title} aria-busy={saving}>
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div class="min-w-0 space-y-1 text-pretty text-sm text-muted-foreground">
      <p>{copy.hint}</p>
      <p>{copy.once}</p>
      {#if !qq||!inbox}
        <p>{!inbox?copy.inboxOff:""} {!qq?copy.qqOff:""}
          <a class="text-foreground underline underline-offset-4" href="/account/settings/preferences#notifications">{copy.settings}</a>
        </p>
      {/if}
    </div>
    <Button id="add-reminder" disabled={saving||editor!==undefined} variant="primary" onclick={(event)=>edit(null,event.currentTarget)}>{copy.add}</Button>
  </div>
  {#if error}
    <Alert.Message variant="destructive">
      {error}
      {#if error!==copy.invalid}
        <Button variant="outline" size="sm" disabled={saving} onclick={async()=>{await invalidateAll();close();}}>{copy.refresh}</Button>
      {/if}
    </Alert.Message>
  {/if}
  {#if editor!==undefined}
    <div class="grid min-w-0 gap-3 border-t pt-4">
      <h2 class="font-semibold">{editor?copy.editTitle:copy.add}</h2>
      <ReminderEditor rule={editor} {copy} {saving} submit={draft=>void write(editor?.id,draft)} cancel={close} />
    </div>
  {:else if !items.length}
    <EmptyState variant="results" title={copy.empty} />
  {:else}
    <ul class="min-w-0 divide-y border-t">
      {#each items as rule (rule.id)}
        <li class="grid min-w-0 gap-2 py-4 [overflow-wrap:anywhere]">
          <h2 class="whitespace-pre-wrap font-medium">{rule.text}</h2>
          <div class="space-y-1 text-sm text-muted-foreground">
            <p>{#if rule.frequency==="cron"}Cron · <code>{rule.cronExpression}</code>{:else}{rule.weekday===null?copy.daily:copy.days[rule.weekday]} · {rule.timeOfDay}{/if} · {rule.timezone}
              {#if rule.endDate} · {copy.until} {rule.endDate}{/if}
            </p>
            <p>{nextTime(rule)}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button variant="outline" disabled={saving} onclick={(event)=>edit(rule,event.currentTarget)}>{copy.edit}</Button>
            {#if rule.nextAt||rule.paused}
              <Button variant="outline" disabled={saving} onclick={()=>toggle(rule)}>{rule.paused?copy.resume:copy.pause}</Button>
            {/if}
            <AlertDialog.Root>
              <AlertDialog.Trigger class={buttonVariants({variant:"ghost"})} type="button" disabled={saving}>{copy.delete}</AlertDialog.Trigger>
              <AlertDialog.Content>
                <AlertDialog.Heading title={copy.deleteTitle} description={`${rule.text}\n${copy.deleteHelp}`} descriptionClass="whitespace-pre-line [overflow-wrap:anywhere]" />
                <AlertDialogClose value="confirm" action={()=>write(rule.id,rule.version)}>
                  {#snippet render({props,state})}
                    <div data-slot="alert-dialog-footer">
                      <AlertDialog.Cancel>{copy.cancel}</AlertDialog.Cancel>
                      <Button {...props} data-agent-confirm={copy.deleteTitle} variant="destructive" loading={state.pending}>{copy.confirmDelete}</Button>
                    </div>
                  {/snippet}
                </AlertDialogClose>
              </AlertDialog.Content>
            </AlertDialog.Root>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>
