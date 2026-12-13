<script lang="ts">
import { Textarea } from "#lib/components/ui/textarea/index.js";

let { label, value }: { label: string; value: string } = $props();
</script>

<label class="grid min-w-0 gap-2">
  <span class="text-sm" role="alert">{label}</span>
  <Textarea
    class="max-h-40 font-mono text-sm"
    readonly
    rows={2}
    {value}
    onfocus={(event) => event.currentTarget.select()}
  />
</label>
