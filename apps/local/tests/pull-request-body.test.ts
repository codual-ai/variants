import { describe, expect, it } from "vitest";
import { bodyOf, titleOf, unlinked } from "../src/server/pull-request-body.js";

const GITHUB = { host: "github.com", name: "acme/app" };
const STORY = { asked: "Make the yearly plan stand out", why: "Bets on one clear price." };
const FOLDER = ".codual/design/plans-first";
const BOTH = { commit: "abc123", before: `${FOLDER}/before.png`, after: `${FOLDER}/after.png` };
const SHOWN = "https://github.com/acme/app/blob/abc123/.codual/design/plans-first";

describe("a pull request's words", () => {
  it("has the ask, the why, the screen before and after by commit, and one closing line", () => {
    expect(bodyOf(STORY, GITHUB, BOTH)).toBe(`**Asked**

> Make the yearly plan stand out

**Why**

Bets on one clear price.

| Before | After |
| --- | --- |
| <img src="${SHOWN}/before.png?raw=true" width="300" alt="The screen before"> | <img src="${SHOWN}/after.png?raw=true" width="300" alt="The screen after"> |

Made with Codual Variants.`);
  });

  it("leaves out the why when the agent gave none, and quotes every line of the ask", () => {
    const body = bodyOf({ asked: "Bolder\nand calmer", why: "" }, GITHUB, BOTH);
    expect(body).toContain("> Bolder\n> and calmer\n\n| Before | After |");
    expect(body).not.toContain("**Why**");
  });

  it("says in one line when the design crashed as its preview opened", () => {
    const crash = "The app crashed: SIGABRT in Plans.total (Plans.swift:4).";
    expect(bodyOf({ ...STORY, crash }, GITHUB, BOTH)).toContain(
      `Bets on one clear price.\n\nThis design crashed when it opened in the preview: ${crash}\n\n| Before | After |`,
    );
  });

  it("says in words where a picture is missing, and why when they were left out", () => {
    const skipped = "The pictures were left out, because design/plans-first was checked out.";
    expect(bodyOf(STORY, GITHUB, { commit: "abc123", after: BOTH.after })).toContain("| No picture. | <img");
    const body = bodyOf(STORY, GITHUB, { commit: "abc123", skipped });
    expect(body).toContain(`| No picture. | No picture. |\n\n${skipped}\n\nMade with Codual Variants.`);
  });

  it("writes a picture's address so a name with other letters still opens", () => {
    const after = ".codual/design/café-été/after.png";
    expect(bodyOf(STORY, GITHUB, { commit: "abc123", after })).toContain(
      "/blob/abc123/.codual/design/caf%C3%A9-%C3%A9t%C3%A9/after.png?raw=true",
    );
  });

  it("keeps names and issue numbers from notifying, linking or closing, in the title too", () => {
    expect(unlinked("thanks @sam, fixes #12")).toBe("thanks @​sam, fixes #​12");
    expect(titleOf("Plans for @sam #3")).toBe("Design: Plans for @​sam #​3");
    expect(bodyOf({ asked: "As @sam said", why: "Closes #12" }, GITHUB, BOTH)).not.toMatch(/[@#](?!​)/);
  });
});
