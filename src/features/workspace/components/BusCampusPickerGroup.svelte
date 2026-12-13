<script lang="ts">
import * as Field from "#lib/components/ui/field/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import type { BusCampusSummary } from "@/features/bus/lib/bus-timetable-types";

let {
  campuses,
  disabled,
  label,
  onSelect,
  selectedCampusId,
  idPrefix,
}: {
  campuses: BusCampusSummary[];
  disabled: boolean;
  label: string;
  onSelect: (campusId: number) => void;
  selectedCampusId: number | null;
  idPrefix: string;
} = $props();

function selectCampus(value: string) {
  if (!value) return;

  const campusId = Number.parseInt(value, 10);
  if (campuses.some((campus) => campus.id === campusId)) {
    onSelect(campusId);
  }
}
</script>

<Field.Field data-disabled={disabled ? "true" : undefined}>
  <Field.Title id={`${idPrefix}-label`}>{label}</Field.Title>
  <ToggleGroup.Root
    aria-labelledby={`${idPrefix}-label`}
    class="grid w-full grid-cols-3"
    required
    spacing={2}
    value={selectedCampusId === null ? "" : String(selectedCampusId)}
    variant="outline"
    onValueChange={selectCampus}
  >
    {#each campuses as campus (campus.id)}
      <ToggleGroup.Item
        class="min-h-11 min-w-0 w-full justify-center whitespace-normal px-1 wrap-anywhere"
        {disabled}
        value={String(campus.id)}
      >
        {campus.namePrimary}
      </ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>
</Field.Field>
