import "../../src/routes/svelte.css";
import { afterEach } from "vitest";

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
});
