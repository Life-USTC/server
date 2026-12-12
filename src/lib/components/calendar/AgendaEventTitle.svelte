<script lang="ts">
let {
  title,
  prefix,
  done = false,
  decorativePrefix = false,
}: {
  title: string;
  prefix?: string;
  done?: boolean;
  decorativePrefix?: boolean;
} = $props();
</script>

{#if prefix && prefix !== title}<span class="font-normal text-muted-foreground" aria-hidden={decorativePrefix ? "true" : undefined}>{prefix}｜</span>{/if}<span class={{ "line-through": done }}>{title}</span>
