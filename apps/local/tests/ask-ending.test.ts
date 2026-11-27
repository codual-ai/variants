import type { Variant } from "@codual/variants-core";
import { describe, expect, it } from "vitest";
import { endingOf } from "../src/server/store.js";

const variant = (id: string, state: "drafting" | "accepted" | "rejected" | "failed"): Variant => ({
  id,
  parent: "original",
  branch: `variants/${id}`,
  platforms: ["react-native"],
  status: state === "rejected" || state === "failed" ? { state, reason: "Why." } : { state },
});

const ask = (ids: readonly string[], count?: number) => ({
  id: "r1",
  text: "Try new looks",
  mode: "explore" as const,
  quickAsk: null,
  from: "original",
  selection: { kind: "screen" as const, screen: "home" },
  keep: { concept: false, layout: false, look: false, text: true, journey: true },
  variants: [...ids],
  seconds: 12,
  ...(count !== undefined && { count }),
});

describe("how an ask ended", () => {
  it("has no ending once it made its count, even after a restart", () => {
    expect(
      endingOf(ask(["a", "b"], 2), [variant("a", "accepted"), variant("b", "accepted")]),
    ).toBeUndefined();
  });

  it("is exhausted when every variant settled and too few were accepted", () => {
    const variants = [variant("a", "accepted"), variant("b", "rejected")];
    expect(endingOf(ask(["a", "b"], 2), variants)).toBe("exhausted");
  });

  it("is interrupted when a variant was left drafting, even after the replacements ran out", () => {
    const variants = [variant("a", "rejected"), variant("b", "failed"), variant("c", "accepted")];
    expect(endingOf(ask(["a", "b", "c"], 2), variants)).toBe("interrupted");
  });

  it("is interrupted when a variant is missing, as after a restart mid-ask", () => {
    expect(endingOf(ask(["a", "b"], 2), [variant("a", "accepted")])).toBe("interrupted");
  });

  it("has no ending for an ask saved before counts", () => {
    expect(endingOf(ask(["a", "b"]), [variant("a", "accepted"), variant("b", "rejected")])).toBeUndefined();
  });
});
