import { MediaQuery } from "svelte/reactivity";

// Match Tailwind's md breakpoint even with a larger browser default font.
export class IsMobile extends MediaQuery {
  constructor() {
    super("(width < 48rem)");
  }
}
