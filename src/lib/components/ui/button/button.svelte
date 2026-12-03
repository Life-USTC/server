<script lang="ts" module>
	import type { Component } from "svelte";
	import { cn, type WithElementRef } from "#lib/utils.js";
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from "svelte/elements";
	import { type VariantProps, tv } from "tailwind-variants";

	export const buttonVariants = tv({
		base: "focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 rounded-lg border border-transparent bg-clip-padding text-sm font-medium focus-visible:ring-3 active:not-aria-[haspopup]:translate-y-px aria-invalid:ring-3 [&_svg:not([class*='size-'])]:size-4 group/button inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none md:min-h-0 md:min-w-0 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
		variants: {
			variant: {
				primary: "bg-primary text-primary-foreground hover:bg-primary/90 disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100",
				default: "bg-accent text-accent-foreground hover:bg-accent/80",
				outline: "border-border bg-background hover:bg-muted hover:text-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50 aria-expanded:bg-muted aria-expanded:text-foreground",
				secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
				ghost: "hover:bg-muted hover:text-foreground dark:hover:bg-muted/50 aria-expanded:bg-muted aria-expanded:text-foreground",
				destructive: "bg-destructive/10 hover:bg-destructive/20 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/20 text-destructive-text focus-visible:border-destructive/40 dark:hover:bg-destructive/30",
				link: "text-primary-text underline-offset-4 hover:underline",
			},
			size: {
				action: "h-auto min-h-11 min-w-0 gap-2 whitespace-normal px-4 py-2 text-sm leading-5 md:min-h-10",
				default: "h-8 gap-1 px-1.5",
				xs: "h-6 gap-1 px-1 text-xs [&_svg:not([class*='size-'])]:size-3",
				sm: "h-7 gap-1 px-1.5 text-[0.8rem] [&_svg:not([class*='size-'])]:size-3.5",
				icon: "size-8",
				"icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
				"icon-sm": "size-7",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>["variant"];
	export type ButtonSize = VariantProps<typeof buttonVariants>["size"];

	export type ButtonProps = WithElementRef<HTMLButtonAttributes> &
		WithElementRef<HTMLAnchorAttributes> & {
			variant?: ButtonVariant;
			size?: ButtonSize;
			loading?: boolean;
			icon?: Component<{ "data-icon"?: string }>;
		};
</script>

<script lang="ts">
	import { Spinner } from "#lib/components/ui/spinner/index.js";
	import { Button as SDKButton } from "@ui-sdk/svelte/button";
	let {
		class: className,
		variant = "default",
		size = "default",
		ref = $bindable(null),
		href = undefined,
		onclick,
		type = "button",
		disabled,
		loading = false,
		icon: Icon,
		children,
		...restProps
	}: ButtonProps = $props();
</script>

{#snippet content()}
  {#if loading}<Spinner data-icon="inline-start" />{:else if Icon}<Icon data-icon="inline-start" />{/if}{@render children?.()}
{/snippet}

{#if href}
	<a
		bind:this={ref}
		data-slot="button"
		data-button-variant={variant}
		class={cn(buttonVariants({ variant, size }), className)}
		{onclick}
		href={disabled ? undefined : href}
		aria-disabled={disabled}
		role={disabled ? "link" : undefined}
		tabindex={disabled ? -1 : undefined}
		{...restProps}
	>
		{@render content()}
	</a>
{:else}
	<SDKButton
		{@attach (element: HTMLButtonElement) => { ref = element; return () => { ref = null; }; }}
		data-slot="button"
		data-button-variant={variant}
		class={cn(buttonVariants({ variant, size }), className)}
		type={type ?? "button"}
    disabled={disabled ?? false}
    onclick={(event) => {
      if (onclick && event.currentTarget instanceof HTMLButtonElement) {
        onclick(event as MouseEvent & { currentTarget: HTMLButtonElement });
      }
    }}
		{...restProps}
	>
		{@render content()}
	</SDKButton>
{/if}
