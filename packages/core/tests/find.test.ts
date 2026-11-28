import { describe, expect, it } from "vitest";
import { findSchema, findsSchema, MAX_FINDS } from "../src/index.js";

const find = {
  title: "Calm onboarding",
  url: "https://example.com/onboarding",
  why: "One question per screen.",
};

describe("finds", () => {
  it("takes a title, a web link, one line on what to borrow, and maybe a picture", () => {
    expect(findSchema.parse({ ...find, imageUrl: "https://example.com/card.jpg" })).toEqual({
      ...find,
      imageUrl: "https://example.com/card.jpg",
    });
    expect(findSchema.parse(find)).toEqual(find);
  });

  it("keeps a find whose picture isn't a web link, without the picture", () => {
    expect(findSchema.parse({ ...find, imageUrl: "javascript:alert(1)" }).imageUrl).toBeUndefined();
    expect(findSchema.parse({ ...find, imageUrl: null }).imageUrl).toBeUndefined();
  });

  it("refuses a find without a web source or a why, and more than 12", () => {
    expect(findSchema.safeParse({ ...find, url: "file:///etc/passwd" }).success).toBe(false);
    expect(findSchema.safeParse({ ...find, why: " " }).success).toBe(false);
    expect(findsSchema.safeParse(Array.from({ length: MAX_FINDS + 1 }, () => find)).success).toBe(false);
  });
});
