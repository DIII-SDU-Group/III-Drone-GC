import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// The operator pages live in the URL; every test starts on the start page.
afterEach(() => {
  window.history.replaceState(null, "", "/");
});
