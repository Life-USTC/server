<script lang="ts">
import { Badge } from "#lib/components/ui/badge/index.js";

let {
  title,
  prefix,
  badge,
  done = false,
  decorativePrefix = false,
}: {
  title: string;
  prefix?: string;
  badge?: string;
  done?: boolean;
  decorativePrefix?: boolean;
} = $props();
</script>

{#if prefix && prefix !== title}<span class="font-normal text-muted-foreground" aria-hidden={decorativePrefix ? "true" : undefined}>{prefix}｜</span>{/if}<span class={{ "line-through": done }}>{title}</span>
{#if badge}
  <Badge variant="secondary" class="align-middle">{badge}</Badge>
{/if}
