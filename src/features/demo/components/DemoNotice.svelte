<script lang="ts">
import { DEMO_EXIT_PATH } from "#lib/auth/demo-request-signal.js";

import { Button } from "#lib/components/ui/button/index.js";
import type { DemoView } from "@/features/demo/lib/demo-types";
import { campusTimestampFormatter } from "@/lib/time/shanghai-format";

let { demo, locale }: { demo: DemoView; locale: string } = $props();
let referenceTime = $derived(
  campusTimestampFormatter(locale).format(new Date(demo.referenceNow)),
);
</script>

<aside class="mb-3 flex items-start justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-sm" data-testid="demo-notice" aria-label={demo.displayName}>
  <details class="min-w-0 flex-1">
    <summary class="cursor-pointer rounded-sm py-1 font-medium focus-visible:outline-2">{demo.displayName}</summary>
    <div class="grid gap-1 py-2 leading-relaxed text-muted-foreground">
      <p id="demo-readonly-reason">{demo.readOnlyReason}</p>
      <p id="demo-unavailable">{demo.unavailableReason}</p>
      <p>{demo.referenceTimeLabel}: {referenceTime}</p>
    </div>
  </details>
  <form method="POST" action={DEMO_EXIT_PATH}>
    <Button size="sm" type="submit" variant="outline">{demo.exitLabel}</Button>
  </form>
</aside>
