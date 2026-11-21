import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom has no layout: nothing resizes, and the workspace measures as a wide window unless a test narrows it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1440 });

afterEach(cleanup);
