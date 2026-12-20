<script lang="ts">
import ChevronLeft from "@lucide/svelte/icons/chevron-left";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import { Button } from "#lib/components/ui/button/index.js";
import * as ButtonGroup from "#lib/components/ui/button-group/index.js";

let {
  label,
  previousLabel,
  nextLabel,
  todayLabel,
  previousHref,
  nextHref,
  todayHref,
  previous,
  next,
  reset,
}: {
  label: string;
  previousLabel: string;
  nextLabel: string;
  todayLabel: string;
  previousHref?: string;
  nextHref?: string;
  todayHref?: string;
  previous?: () => void;
  next?: () => void;
  reset?: () => void;
} = $props();
</script>

<ButtonGroup.Root class="calendar-controls" aria-label={label}>
  <Button icon={ChevronLeft} variant="outline" size="icon" class="size-11 md:size-8" aria-label={previousLabel} href={previousHref} onclick={previous} />
  <Button variant="outline" class="h-11 min-w-11 px-1.5 py-0 font-normal md:h-8 md:min-w-8 md:px-2" href={todayHref} onclick={reset}>{todayLabel}</Button>
  <Button icon={ChevronRight} variant="outline" size="icon" class="size-11 md:size-8" aria-label={nextLabel} href={nextHref} onclick={next} />
</ButtonGroup.Root>
