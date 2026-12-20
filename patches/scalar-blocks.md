# Scalar API reference copy feedback

The reference sends link-copy results through `@scalar/use-toasts`. In
`@scalar/blocks` 0.13.0 the Markdown and endpoint buttons instead show
success in their icons, tooltips and live text. The two patched lines send
those results through the same Scalar notification API after the clipboard
write succeeds. Scalar still generates the Markdown, copies the endpoint,
handles errors and checks whether a pending Markdown request is current.

The [client adapter](../src/features/api-docs/lib/api-reference-client.ts)
registers the site toaster for the lifetime of the mounted reference. The
installed version of Scalar emits English copy results even in Chinese.
Keep the message mapping and the version of `@scalar/use-toasts` in sync
with the installed reference when upgrading.

Remove the patch and its `patchedDependencies` entry once Scalar exposes
these copy completions through its notification API or a supported callback.
Run the [API reference workflows](../tests/workflows/api-docs.browser.spec.ts)
after a frozen install to check actual clipboard contents, focus, rejection
and retry in both layouts.
