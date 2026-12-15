<script lang="ts">
import type { Snippet } from "svelte";
import {
  Button,
  type ButtonProps,
  type ButtonVariant,
} from "#lib/components/ui/button/index.js";
import * as Tooltip from "#lib/components/ui/tooltip/index.js";

let {
  label,
  icon,
  loading = false,
  disabled = false,
  href,
  "data-sveltekit-preload-data": preloadData,
  title,
  type = "button",
  variant = "outline",
  onclick,
  children,
}: {
  label: string;
  icon?: ButtonProps["icon"];
  loading?: boolean;
  disabled?: boolean;
  href?: string;
  "data-sveltekit-preload-data"?: false;
  title?: string | null;
  type?: "button" | "submit" | "reset";
  variant?: ButtonVariant;
  onclick?: (event: MouseEvent) => void;
  children?: Snippet;
} = $props();
</script>

<Tooltip.Root>
  <Tooltip.Trigger>
    {#snippet render({ props })}
      <Button
        {...props}
        aria-label={label}
        aria-busy={loading || undefined}
        class="icon-action"
        {title}
        {disabled}
        {icon}
        {loading}
        {href}
        data-sveltekit-preload-data={preloadData}
        size="icon"
        type={href ? undefined : type}
        {variant}
        {onclick}
      >
        {@render children?.()}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>{label}</Tooltip.Content>
</Tooltip.Root>
