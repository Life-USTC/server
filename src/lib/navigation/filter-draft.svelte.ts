import { untrack } from "svelte";
import { getWebAnalytics } from "#lib/metrics/google-analytics.js";
import { afterNavigate, beforeNavigate } from "$app/navigation";

function filterDraft(filters: Record<string, string | null | undefined>) {
  return Object.fromEntries(
    Object.entries(filters).map(([key, value]) => [key, value ?? ""]),
  );
}

/** Keep edits newer than the native GET submission that just completed. */
export function createFilterDraft(
  applied: () => Record<string, string | null | undefined>,
) {
  let values = $state(filterDraft(untrack(applied)));
  const analytics = getWebAnalytics();
  const submissions = new WeakMap<SubmitEvent, Record<string, string>>();
  const removals = new WeakMap<MouseEvent, Record<string, string>>();

  let form: HTMLFormElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let composing = false;
  let pending = false;
  function cancel() {
    clearTimeout(timer);
    pending = false;
  }
  function schedule() {
    cancel();
    pending = true;
    if (!composing) timer = setTimeout(() => form?.requestSubmit(), 250);
  }
  beforeNavigate(({ type }) => {
    if (type !== "form") cancel();
  });

  afterNavigate((navigation) => {
    if (navigation.shallow || navigation.type === "enter") return;
    const submitted =
      navigation.type === "form"
        ? submissions.get(navigation.event)
        : navigation.type === "link"
          ? removals.get(navigation.event)
          : undefined;
    const newer = submitted
      ? Object.fromEntries(
          Object.entries(values).filter(
            ([name, value]) => value !== (submitted[name] ?? ""),
          ),
        )
      : {};
    values = { ...filterDraft(applied()), ...newer };
    // Removing a chip can interrupt an edit before its debounce expires.
    if (navigation.type === "link" && Object.keys(newer).length) schedule();
  });

  return {
    get values() {
      return values;
    },
    // Use the same GET encoding for typing, changes in a portal and Enter.
    autoSubmit(node: HTMLFormElement) {
      form = node;
      function start() {
        composing = true;
        clearTimeout(timer);
      }
      function end() {
        composing = false;
        if (pending) schedule();
      }
      document.addEventListener("compositionstart", start);
      document.addEventListener("compositionend", end);
      return {
        destroy() {
          cancel();
          document.removeEventListener("compositionstart", start);
          document.removeEventListener("compositionend", end);
          form = undefined;
        },
      };
    },
    replace(patch: Record<string, string>) {
      cancel();
      values = { ...values, ...patch };
    },
    update(patch: Record<string, string>) {
      analytics.tracker?.filter("form_start");
      schedule();
      values = { ...values, ...patch };
    },
    /** A chip is a targeted applied intent, while other URL navigation resets drafts. */
    remove(
      event: MouseEvent,
      names: readonly string[],
      targetAppliedPatch: Record<string, string> = {},
    ) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return false;
      const baseline = filterDraft(applied());
      for (const name of names) delete baseline[name];
      Object.assign(baseline, targetAppliedPatch);
      removals.set(event, baseline);
      // Keep explicit clears so a second click on the previous results cannot
      // restore a field while the first navigation is still pending.
      values = {
        ...values,
        ...Object.fromEntries(names.map((name) => [name, ""])),
      };
      return true;
    },
    submit(event: SubmitEvent) {
      cancel();
      analytics.tracker?.filter("form_submit");
      submissions.set(event, { ...values });
    },
  };
}
