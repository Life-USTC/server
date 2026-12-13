<script lang="ts">
import CheckIcon from "@lucide/svelte/icons/check";
import { Button } from "#lib/components/ui/button/index.js";
import { Checkbox } from "#lib/components/ui/checkbox/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Input } from "#lib/components/ui/input/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import {
  type NumericFilterOperator,
  type TableFilterField,
  type TableFilterLabels,
  tableFilterValues,
} from "@/lib/table-filters";

let {
  fields,
  values,
  onchange,
  labels,
  idPrefix,
  formId,
  invalidField,
  stackOperators = false,
}: {
  fields: TableFilterField[];
  values: Record<string, string>;
  onchange: (patch: Record<string, string>) => void;
  labels: TableFilterLabels;
  idPrefix: string;
  formId?: string;
  invalidField?: string;
  stackOperators?: boolean;
} = $props();

const symbols: Record<NumericFilterOperator, string> = {
  eq: "=",
  ne: "≠",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  between: "↔",
};
const operators = $derived(
  Object.entries(labels.operators) as [NumericFilterOperator, string][],
);

// A filter restored from a URL can contain options that are no longer listed.
function visibleOptions(
  options: NonNullable<TableFilterField["options"]>,
  selected: Set<string>,
) {
  const available = options.filter((option) => option.value !== "");
  if (!selected.size) return available;
  const known = new Set(available.map((option) => option.value));
  for (const value of selected) {
    if (!known.has(value)) available.push({ value, label: value });
  }
  return available;
}

function toggle(name: string, value: string, checked: boolean) {
  const selected = tableFilterValues(values[name]);
  onchange({
    [name]: (checked
      ? [...selected, value]
      : selected.filter((item) => item !== value)
    ).join(","),
  });
}
</script>

<Field.Group class="gap-3">
  {#each fields as field (field.name)}
    {@const id = `${idPrefix}-${field.name}`}
    {@const temporal = field.type === "date" || field.type === "time"}
    {#if field.options}
      {@const selected = new Set(tableFilterValues(values[field.name]))}
      <Field.Set class="gap-2" data-filter-field={field.name} aria-labelledby={`${id}-legend`}>
        <Field.Legend class="flex w-full items-center justify-between gap-3">
          <span id={`${id}-legend`}>{field.label}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="min-h-11 md:pointer-fine:min-h-8"
            disabled={selected.size === 0}
            onclick={() => onchange({ [field.name]: "" })}
          >
            {labels.clear}
          </Button>
        </Field.Legend>
        <div class="grid max-h-56 gap-1 overflow-y-auto py-1">
          {#each visibleOptions(field.options, selected) as option (option.value)}
            {@const optionId = `${id}-${option.value}`}
            {@const checked = selected.has(option.value)}
            <Field.Field orientation="horizontal" class="min-h-11 md:pointer-fine:min-h-8">
              {#if field.nativeCheckbox}
                <span class="relative flex size-4 shrink-0 items-center justify-center">
                  <input type="checkbox" id={optionId} {checked} data-slot="checkbox"
                    class="size-4 appearance-none rounded-sm border border-muted-foreground outline-none transition-colors checked:border-primary checked:bg-primary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring dark:border-input dark:bg-input/30 dark:checked:bg-primary dark:focus-visible:ring-ring/50 forced-colors:appearance-auto"
                    onchange={(event) => toggle(field.name, option.value, event.currentTarget.checked)}
                  />
                  {#if checked}
                    <CheckIcon class="pointer-events-none absolute size-3.5 text-primary-foreground forced-colors:hidden" aria-hidden="true" />
                  {/if}
                </span>
              {:else}
                <Checkbox id={optionId} {checked} onCheckedChange={(checked) => toggle(field.name, option.value, checked)} />
              {/if}
              <Field.Label for={optionId} class="min-h-11 flex-1 md:pointer-fine:min-h-8">{option.label}</Field.Label>
            </Field.Field>
          {/each}
        </div>
        {#if field.description}<Field.Description>{field.description}</Field.Description>{/if}
      </Field.Set>
    {:else}
      {@const invalid = invalidField === field.name}
      {@const comparison = `${field.name}Op`}
      {#snippet input(name: string, inputId: string)}
        <Input
          class="min-w-0 flex-1"
          id={inputId}
          form={formId}
          type={field.type ?? "text"}
          min={field.min}
          step={field.step}
          placeholder={labels.any}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-error` : undefined}
          value={values[name] ?? ""}
          oninput={(event) => onchange({ [name]: event.currentTarget.value })}
        />
      {/snippet}
      <Field.Field data-filter-field={field.name} for={id} label={field.label}>
        <div class={temporal ? "grid min-w-0 gap-2" : "flex min-w-0 items-center gap-2"} class:flex-wrap={stackOperators && !temporal}>
          {#if field.type && field.type !== "text"}
            <NativeSelect.Root
              aria-label={`${field.label} · ${labels.operator}`}
              value={values[comparison] || "eq"}
              onchange={(event) => onchange({ [comparison]: event.currentTarget.value })}
              class={temporal || stackOperators ? "w-full" : "w-28 shrink-0"}
            >
              {#each operators as [operator, label] (operator)}
                <option value={operator}>{symbols[operator]} {label}</option>
              {/each}
            </NativeSelect.Root>
          {/if}
          {@render input(field.name, id)}
          {#if field.type && field.type !== "text" && values[comparison] === "between"}
            <span aria-hidden="true" class={temporal ? "hidden" : "text-muted-foreground"}>–</span>
            <label class="sr-only" for={`${id}-maximum`}>{field.label} · {labels.maximum}</label>
            {@render input(`${field.name}Max`, `${id}-maximum`)}
          {/if}
        </div>
        {#if field.description}<Field.Description>{field.description}</Field.Description>{/if}
      </Field.Field>
    {/if}
  {/each}
</Field.Group>
