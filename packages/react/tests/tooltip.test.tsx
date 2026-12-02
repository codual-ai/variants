import { act, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Tooltip } from "../src/ui/tooltip.js";

describe("a tooltip", () => {
  it("with nothing to say, never points its trigger at a note", () => {
    render(
      <Tooltip content={null} open>
        <button type="button">Go</button>
      </Tooltip>,
    );
    expect(screen.getByRole("button", { name: "Go" })).not.toHaveAttribute("aria-describedby");
  });

  it("hovered with nothing to say, stays closed once it has something", async () => {
    const user = userEvent.setup();
    const note = (content: string | null) => (
      <Tooltip content={content}>
        <button type="button">Go</button>
      </Tooltip>
    );
    const { rerender } = render(note(null));
    await user.hover(screen.getByRole("button", { name: "Go" }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    rerender(note("Wait for this ask to finish."));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
