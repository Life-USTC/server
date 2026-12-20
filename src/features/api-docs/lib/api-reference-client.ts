import { createApiReference } from "@scalar/api-reference";
import { initializeToasts } from "@scalar/use-toasts";
import { toast } from "@ui-sdk/svelte/toast";
import type { AppPageCopy } from "@/lib/shell/page-copy";

export function mountApiReference(
  node: HTMLElement,
  configuration: Parameters<typeof createApiReference>[1],
  copy: AppPageCopy["apiDocs"],
) {
  const reference = createApiReference(node, configuration);
  // Scalar sends plain English clipboard results even in a translated reference.
  const confirmations = new Map([
    ["Copied to the clipboard", copy.copied],
    ["Markdown copied", copy.markdownCopied],
    ["Endpoint URL copied", copy.endpointCopied],
  ]);
  let notice: string | undefined;
  const unregister = initializeToasts((message, level, options) => {
    const confirmation = confirmations.get(message);
    if (confirmation) {
      notice = toast.success(confirmation, { id: notice, duration: 1800 });
    } else if (message === "Failed to copy to clipboard") {
      notice = toast.error(copy.copyFailed, { id: notice });
    } else {
      const type = level === "warn" ? "warning" : (level ?? "info");
      notice = toast[type](message, {
        id: notice,
        description: options?.description,
        duration: options?.timeout,
      });
    }
  });
  return () => {
    unregister();
    if (notice !== undefined) toast.dismiss(notice);
    reference.destroy();
  };
}
