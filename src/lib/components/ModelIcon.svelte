<script lang="ts">
import { type ModelIconName, modelIcons } from "#lib/model-icons.js";

let { model }: { model: ModelIconName } = $props();
const Icon = $derived(modelIcons[model]);
</script>

<Icon aria-hidden="true" class="me-1 inline size-4 shrink-0 align-[-0.125em]" />
