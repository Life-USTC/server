<script lang="ts">
import SectionDetailPage from "../+page.svelte";
import type { ActionData, PageData } from "./$types";

let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<SectionDetailPage {data} {form} />
