import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { PlanOutcome, VariantsSnapshot } from "../src/types.js";
import { NO_ANSWER } from "../src/workspace/pending-action.js";
import { PLAN_DEADLINE_MS, PLAN_FAILED } from "../src/workspace/use-pull-request-flow.js";
import { acmeSnapshot, fakeSource } from "./helpers/acme.js";
import { card, preview, renderWorkspace } from "./helpers/render.js";

/** The sample project, on GitHub or not, changed by `changes`. */
function project(github: VariantsSnapshot["project"]["github"], changes: Partial<VariantsSnapshot> = {}) {
  const snapshot = acmeSnapshot();
  return { ...snapshot, project: { ...snapshot.project, github }, ...changes };
}

const PULL_REQUEST = { number: 12, url: "https://github.com/acme/habits/pull/12", state: "open" } as const;
const ON_GITHUB = { ok: true, repo: "acme/habits" } as const;
const PLAN = { branch: "design/dark-premium-2", repo: "acme/habits", base: "main" };
/** What the user was shown, which goes with the request for the server to refuse if it changed. */
const SHOWN = { branch: PLAN.branch, base: PLAN.base };
const OPENED = { saved: { dark: PLAN.branch }, pullRequests: { dark: PULL_REQUEST } };

/** The workspace on a project on GitHub, with Dark premium on the phone and a plan for its pull request. */
async function onGithub(changes: Partial<VariantsSnapshot> = {}) {
  const rendered = renderWorkspace(fakeSource(project(ON_GITHUB, changes)));
  rendered.source.planPullRequest.mockResolvedValue({ ok: true, plan: PLAN });
  await rendered.user.click(card("Dark premium"));
  return rendered;
}
const mainButton = (name: string | RegExp) => within(preview()).getByRole("button", { name });
const dialog = () => screen.queryByRole("dialog", { name: "Push this design to GitHub?" });
const confirmButton = () => screen.getByRole("button", { name: "Push and open pull request" });

describe("Create pull request", () => {
  it("asks first, saying what the server says is pushed and where, then creates it and shows it", async () => {
    const { source, publish, user } = await onGithub();
    let answerPlan = (_plan: PlanOutcome) => {};
    source.planPullRequest.mockReturnValue(new Promise((resolve) => (answerPlan = resolve)));
    await user.click(mainButton("Create pull request"));
    expect(source.planPullRequest).toHaveBeenCalledExactlyOnceWith("dark");
    // Nothing is being created yet, and the button doesn't say so: it waits, off, for what would be pushed.
    expect(mainButton("Create pull request")).toHaveAttribute("aria-disabled", "true");
    await act(async () => answerPlan({ ok: true, plan: PLAN }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Codual will push the branch design/dark-premium-2 to acme/habits and open a pull request into main.",
    );
    expect(source.createPullRequest).not.toHaveBeenCalled();
    await user.click(confirmButton());
    expect(dialog()).not.toBeInTheDocument();
    // The branch the user was shown goes with the request, for the server to refuse if it changed.
    expect(source.createPullRequest).toHaveBeenCalledExactlyOnceWith("dark", {
      asksBeforePullRequest: true,
      ...SHOWN,
    });
    const creating = mainButton("Creating pull request…");
    expect(creating).toHaveAttribute("aria-disabled", "true");
    await user.click(creating);
    expect(source.createPullRequest).toHaveBeenCalledTimes(1);

    act(() => publish(project(ON_GITHUB, OPENED)));
    const view = within(preview()).getByRole("link", { name: "View pull request ↗" });
    const opened = screen.getByRole("link", { name: "Pull request #12 opened ↗" });
    expect(opened.parentElement).toHaveTextContent(/^✓ Pull request #12 opened ↗$/);
    for (const link of [view, opened]) {
      expect(link).toHaveAttribute("href", PULL_REQUEST.url);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("keeps the keyboard on the button through the question, and on the link it becomes", async () => {
    const { publish, user } = await onGithub();
    await user.click(mainButton("Create pull request"));
    expect(await screen.findByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Escape}");
    expect(dialog()).not.toBeInTheDocument();
    await waitFor(() => expect(mainButton("Create pull request")).toHaveFocus());

    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(mainButton("Create pull request")).toHaveFocus());
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Push and open pull request" }));
    act(() => publish(project(ON_GITHUB, OPENED)));
    expect(within(preview()).getByRole("link", { name: "View pull request ↗" })).toHaveFocus();
  });

  it("asks no more once told not to: the choice goes with the request, then the project remembers", async () => {
    const { source, publish, user } = await onGithub();
    await user.click(mainButton("Create pull request"));
    await user.click(await screen.findByRole("checkbox", { name: "Don't ask again for this project" }));
    await user.click(confirmButton());
    expect(source.createPullRequest).toHaveBeenCalledWith("dark", { asksBeforePullRequest: false, ...SHOWN });

    const remembered = project(ON_GITHUB, OPENED);
    act(() => publish({ ...remembered, project: { ...remembered.project, asksBeforePullRequest: false } }));
    await user.click(card("Warm minimal"));
    await user.click(mainButton("Create pull request"));
    expect(dialog()).not.toBeInTheDocument();
    expect(source.planPullRequest).toHaveBeenCalledTimes(1);
    expect(source.createPullRequest).toHaveBeenLastCalledWith("minimal", {});
  });

  it("drops the question when the phone moves to another design under it, pushing nothing", async () => {
    const { source, publish, user } = await onGithub();
    await user.click(mainButton("Create pull request"));
    expect(await screen.findByRole("dialog")).toBeVisible();
    const base = project(ON_GITHUB);
    const variants = base.tree.variants.filter(({ id }) => id !== "dark");
    act(() => publish({ ...base, tree: { current: "minimal", variants } }));
    expect(dialog()).not.toBeInTheDocument();
    // Over for good: it doesn't come back when the design is on the phone again.
    act(() => publish(base));
    await user.click(card("Dark premium"));
    expect(dialog()).not.toBeInTheDocument();
    expect(source.createPullRequest).not.toHaveBeenCalled();
  });

  it("says why no pull request can be planned, above the phone, without asking", async () => {
    const { source, user } = await onGithub();
    const refused: PlanOutcome = {
      ok: false,
      reason: "No branch is checked out for the pull request to go into.",
    };
    source.planPullRequest.mockResolvedValue(refused);
    await user.click(mainButton("Create pull request"));
    expect(await within(preview()).findByRole("alert")).toHaveTextContent(refused.reason);
    expect(dialog()).not.toBeInTheDocument();
    expect(mainButton("Create pull request")).not.toHaveAttribute("aria-disabled");
  });

  it("stays View pull request once the pull request is merged: the design is in the code", async () => {
    const merged = { dark: { ...PULL_REQUEST, state: "merged" } } as const;
    await onGithub({ saved: OPENED.saved, pullRequests: merged });
    expect(within(preview()).getByRole("link", { name: "View pull request ↗" })).toHaveAttribute(
      "href",
      PULL_REQUEST.url,
    );
    expect(within(preview()).queryByRole("button", { name: "Create pull request" })).not.toBeInTheDocument();
    expect(card("Dark premium")).toHaveAccessibleName(/, PR #12 merged$/);
  });

  it("reuses a saved variant's branch, and comes back when its pull request is closed without merging", async () => {
    const { publish, user } = await onGithub(OPENED);
    expect(within(preview()).getByRole("link", { name: "View pull request ↗" })).toBeVisible();
    act(() => publish(project(ON_GITHUB, { saved: OPENED.saved })));
    await user.click(mainButton("Create pull request"));
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("marks a design's card with its open pull request, in place of its branch", async () => {
    await onGithub(OPENED);
    expect(card("Dark premium")).toHaveAccessibleName(/, PR #12 open$/);
    expect(card("Dark premium")).not.toHaveAccessibleName(/saved as branch/i);
  });

  it("opens only a pull request's own address on GitHub as a link", async () => {
    const script = { ...PULL_REQUEST, url: "javascript:alert(1)//github.com/acme/habits/pull/12" };
    const { publish } = await onGithub();
    act(() => publish(project(ON_GITHUB, { pullRequests: { dark: script } })));
    expect(screen.queryAllByRole("link", { name: /pull request/i })).toEqual([]);
    expect(screen.getByText("✓ Pull request #12 opened")).toBeVisible();
    expect(mainButton("Create pull request")).toBeVisible();
  });

  it("says once, above the phone, why it was refused, offers it again, and no Undo for its save", async () => {
    const { source, publish, user } = await onGithub();
    const reason = "design/dark-premium-2 was pushed, but the pull request wasn't opened. GitHub said: no.";
    source.createPullRequest.mockResolvedValue({ ok: false, reason });
    await user.click(mainButton("Create pull request"));
    await user.click(await screen.findByRole("button", { name: "Push and open pull request" }));
    act(() => publish(project(ON_GITHUB, { saved: OPENED.saved, error: reason })));
    expect(screen.getAllByText(reason)).toHaveLength(1);
    expect(within(preview()).getByRole("alert")).toHaveTextContent(reason);
    expect(screen.getByText(/^✓ Saved as branch$/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(mainButton("Create pull request")).not.toHaveAttribute("aria-disabled");
  });
  it("says so, and offers the button again, when what would be pushed can't be worked out", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    const rendered = renderWorkspace(fakeSource(project(ON_GITHUB)));
    fireEvent.click(card("Dark premium"));
    rendered.source.planPullRequest.mockReturnValue(new Promise(() => {}));
    fireEvent.click(mainButton("Create pull request"));
    await act(() => vi.advanceTimersByTimeAsync(PLAN_DEADLINE_MS));
    expect(within(preview()).getByRole("alert")).toHaveTextContent(PLAN_FAILED);
    expect(mainButton("Create pull request")).not.toHaveAttribute("aria-disabled");

    rendered.source.planPullRequest.mockRejectedValue(new Error("lost"));
    fireEvent.click(mainButton("Create pull request"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(within(preview()).getByRole("alert")).toHaveTextContent(PLAN_FAILED);
    expect(dialog()).not.toBeInTheDocument();
  });

  it("closes the question when another window opens the pull request meanwhile", async () => {
    const { source, publish, user } = await onGithub();
    await user.click(mainButton("Create pull request"));
    expect(await screen.findByRole("dialog")).toBeVisible();
    act(() => publish(project(ON_GITHUB, OPENED)));
    expect(dialog()).not.toBeInTheDocument();
    expect(source.createPullRequest).not.toHaveBeenCalled();
    expect(within(preview()).getByRole("link", { name: "View pull request ↗" })).toBeVisible();
  });

  it("keeps the workspace's shortcuts off while the question is open", async () => {
    const { source, user } = await onGithub();
    await user.click(mainButton("Create pull request"));
    expect(await screen.findByRole("dialog")).toBeVisible();
    const picks = source.pick.mock.calls.length;
    // On a button, where a key is nobody's to type: only the question being open keeps the shortcuts off.
    act(() => screen.getByRole("button", { name: "Cancel" }).focus());
    await user.keyboard("]s");
    expect(dialog()).toBeVisible();
    expect(source.pick).toHaveBeenCalledTimes(picks);
    expect(screen.getByRole("heading", { name: "Dark premium", hidden: true })).toBeInTheDocument();
  });

  it("stops saying Codual didn't answer once the pull request shows after all", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    const snapshot = project(ON_GITHUB);
    const quiet = { ...snapshot, project: { ...snapshot.project, asksBeforePullRequest: false } };
    const { source, publish } = renderWorkspace(fakeSource(quiet));
    source.createPullRequest.mockReturnValue(new Promise(() => {}));
    fireEvent.click(card("Dark premium"));
    fireEvent.click(mainButton("Create pull request"));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(within(preview()).getByRole("alert")).toHaveTextContent(NO_ANSWER);
    act(() => publish({ ...quiet, ...OPENED }));
    expect(within(preview()).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(preview()).getByRole("link", { name: "View pull request ↗" })).toBeVisible();
  });
});
