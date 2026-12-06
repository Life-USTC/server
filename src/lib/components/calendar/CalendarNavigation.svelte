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

<ButtonGroup.Root aria-label={label}>
  <Button icon={ChevronLeft} variant="outline" size="icon" aria-label={previousLabel} href={previousHref} onclick={previous} />
  <Button variant="outline" class="font-normal" href={todayHref} onclick={reset}>{todayLabel}</Button>
  <Button icon={ChevronRight} variant="outline" size="icon" aria-label={nextLabel} href={nextHref} onclick={next} />
</ButtonGroup.Root>
