<script lang="ts">
	import { Switch, SwitchThumb } from "@ui-sdk/svelte/switch";
	import type { ComponentProps } from "svelte";
	import { cn } from "#lib/utils.js";

	let {
		ref = $bindable(null),
		class: className,
		checked = $bindable(false),
		size = "default",
		...restProps
	}: ComponentProps<typeof Switch> & { ref?: HTMLButtonElement | null } & {
		size?: "sm" | "default";
	} = $props();
</script>

<Switch
	{@attach (element: HTMLButtonElement) => { ref = element; return () => { ref = null; }; }}
	bind:checked
	data-slot="switch"
	data-size={size}
	class={cn(
		"data-checked:bg-primary data-checked:border-primary-text dark:data-checked:border-transparent data-unchecked:bg-input focus-visible:border-ring focus-visible:ring-ring dark:focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 dark:data-unchecked:bg-input/80 shrink-0 rounded-full border border-muted-foreground dark:border-transparent focus-visible:ring-3 aria-invalid:ring-3 data-[size=default]:h-[18.4px] data-[size=default]:w-[32px] data-[size=sm]:h-[14px] data-[size=sm]:w-[24px] peer group/switch relative inline-flex items-center transition-all outline-none after:absolute after:-inset-x-3 after:-inset-y-2 data-disabled:cursor-not-allowed data-disabled:opacity-50",
		className
	)}
	{...restProps}
>
	<SwitchThumb
		data-slot="switch-thumb"
		class="bg-background data-unchecked:bg-muted-foreground dark:data-unchecked:bg-foreground data-checked:bg-primary-foreground rounded-full group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 group-data-[size=default]/switch:data-checked:translate-x-[calc(100%-2px)] group-data-[size=sm]/switch:data-checked:translate-x-[calc(100%-2px)] group-data-[size=default]/switch:data-unchecked:translate-x-0 group-data-[size=sm]/switch:data-unchecked:translate-x-0 pointer-events-none block ring-0 transition-transform rtl:data-checked:translate-x-[calc(-100%)]"
	/>
</Switch>
