<script lang="ts">
import { untrack } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import { NativeSelect } from "#lib/components/ui/native-select/index.js";
import { Textarea } from "#lib/components/ui/textarea/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import {
  cronMaxLength,
  parseReminderCron,
} from "@/features/workspace/lib/reminder-cron";
import type {
  Reminder,
  ReminderDraft,
  ReminderEdit,
} from "@/lib/api/schemas/workspace-reminders";
import type { AppPageCopy } from "@/lib/shell/page-copy";

interface Props {
  copy: AppPageCopy["inbox"]["reminders"];
  rule: Reminder | null;
  saving: boolean;
  submit: (draft: ReminderDraft | ReminderEdit) => void;
  cancel: () => void;
}
let { rule, copy, saving, submit, cancel }: Props = $props();
const initial = untrack(() => rule);
let text = $state(initial?.text ?? "");
let frequency = $state<string>(initial?.frequency ?? "daily");
let weekday = $state(String(initial?.weekday ?? 1));
let timeOfDay = $state(initial?.timeOfDay ?? "09:00");
let cronExpression = $state(initial?.cronExpression ?? "30 8 * * 1-5");
const validSchedule = $derived(
  frequency === "cron" ? !!parseReminderCron(cronExpression) : !!timeOfDay,
);
let timezone = $state(initial?.timezone ?? "Asia/Shanghai");
let endDate = $state(initial?.endDate ?? "");
const requestId = crypto.randomUUID();

function save(event: SubmitEvent) {
  event.preventDefault();
  if (saving || !validSchedule) return;
  const fields = {
    text: text.trim(),
    frequency:
      frequency === "cron"
        ? ("cron" as const)
        : frequency === "weekly"
          ? ("weekly" as const)
          : ("daily" as const),
    weekday: frequency === "weekly" ? Number(weekday) : null,
    ...(frequency === "cron"
      ? { cronExpression: cronExpression.trim() }
      : { timeOfDay }),
    timezone: timezone.trim(),
    endDate: endDate || null,
    paused: initial?.paused ?? false,
  };
  submit(
    initial
      ? { ...fields, version: initial.version }
      : { ...fields, requestId },
  );
}
</script>

<form aria-label={rule?copy.editTitle:copy.add} class="grid min-w-0 gap-4" onsubmit={save}>
  <Field.Field label={copy.text} for="reminder-text">
    <Textarea id="reminder-text" class="resize-y" bind:value={text} maxlength={500} placeholder={copy.placeholder}
      required disabled={saving} {@attach (element:HTMLTextAreaElement)=>element.focus()} />
  </Field.Field>
  <div class="grid min-w-0 gap-3 md:grid-cols-2">
    <Field.Field>
      <Field.Title id="reminder-frequency">{copy.frequency}</Field.Title>
      <ToggleGroup.Root class="grid w-full grid-cols-3" variant="outline" spacing={2} bind:value={frequency}
        aria-labelledby="reminder-frequency" required disabled={saving}>
        <ToggleGroup.Item class="w-full" value="daily">{copy.daily}</ToggleGroup.Item>
        <ToggleGroup.Item class="w-full" value="weekly">{copy.weekly}</ToggleGroup.Item>
        <ToggleGroup.Item class="w-full" value="cron">Cron</ToggleGroup.Item>
      </ToggleGroup.Root>
    </Field.Field>
    {#if frequency==="weekly"}
      <Field.Field label={copy.weekday} for="reminder-day">
        <NativeSelect id="reminder-day" class="w-full" disabled={saving} bind:value={weekday}
          options={[1,2,3,4,5,6,0].map(day=>({value:String(day),label:copy.days[day]}))} />
      </Field.Field>
    {/if}
    {#if frequency==="cron"}
      <Field.Field label={copy.cronExpression} for="reminder-cron">
        <Input id="reminder-cron" class="font-mono" bind:value={cronExpression} maxlength={cronMaxLength}
          autocomplete="off" spellcheck={false} required disabled={saving}
          aria-invalid={!validSchedule} aria-describedby={validSchedule?"reminder-cron-help":"reminder-cron-help reminder-cron-error"}/>
        <Field.Description id="reminder-cron-help">{copy.cronHelp}</Field.Description>
        {#if !validSchedule}
          <Field.Error id="reminder-cron-error">{copy.cronInvalid}</Field.Error>
        {/if}
      </Field.Field>
    {:else}
      <Field.Field label={copy.time} for="reminder-clock">
        <Input id="reminder-clock" type="time" required disabled={saving} bind:value={timeOfDay}/>
      </Field.Field>
    {/if}
    <Field.Field label={copy.zone} for="reminder-zone">
      <Input id="reminder-zone" bind:value={timezone} maxlength={100} required disabled={saving} aria-describedby="reminder-zone-help" />
      <Field.Description id="reminder-zone-help">{copy.zoneHelp}</Field.Description>
    </Field.Field>
    <Field.Field label={copy.end} for="reminder-end">
      <Input id="reminder-end" type="date" disabled={saving} bind:value={endDate} aria-describedby="reminder-end-help"/>
      <Field.Description id="reminder-end-help">{copy.endHelp}</Field.Description>
    </Field.Field>
  </div>
  <div class="flex flex-wrap gap-2">
    <Button type="submit" variant="primary" loading={saving} disabled={saving||!text.trim()||!validSchedule||!timezone.trim()}>{copy.save}</Button>
    <Button variant="outline" disabled={saving} onclick={cancel}>{copy.cancel}</Button>
  </div>
</form>
