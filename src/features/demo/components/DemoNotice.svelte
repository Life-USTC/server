<script lang="ts">
import type { Snippet } from "svelte";
import { DEMO_EXIT_PATH } from "#lib/auth/demo-request-signal.js";
import { Button } from "#lib/components/ui/button/index.js";
import type { DemoView } from "@/features/demo/lib/demo-types";
import { campusTimestampFormatter } from "@/lib/time/shanghai-format";

let {
  demo,
  locale,
  children,
}: { demo: DemoView; locale: string; children?: Snippet } = $props();
let referenceTime = $derived(
  campusTimestampFormatter(locale).format(new Date(demo.referenceNow)),
);
</script>

<div class="mb-4 flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm" data-testid="demo-notice">
<details class="min-w-0 flex-1">
  <summary class="min-h-11 cursor-pointer rounded-sm py-3 font-medium md:min-h-8 md:py-1.5 focus-visible:outline-2 focus-visible:outline-ring">{demo.displayName}</summary>
  <div class="mt-3 grid gap-3 text-muted-foreground">
    {@render children?.()}
    <p id="demo-readonly-reason">{demo.readOnlyReason}</p>
    <p id="demo-unavailable">{demo.unavailableReason}</p>
    <p>{demo.referenceTimeLabel}: {referenceTime}</p>
  </div>
</details>
<form method="POST" action={DEMO_EXIT_PATH}>
  <Button type="submit" variant="ghost">{demo.exitLabel}</Button>
</form>
</div>
