import { rm } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { pullRequestSchema, type Snapshot } from "../src/api.js";
import { remoteRefusal } from "../src/server/push-design.js";
import { explore, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { onGithub, PULL_URL } from "./helpers/github.js";
import { openWorkspace, servedWorkspace } from "./helpers/served.js";

const BRANCH = "design/direction-1";
const VARIANT = { variant: "run1/1" };
const PICTURES = `https://github.com/acme/app/blob/COMMIT/.codual/${BRANCH}`;
const BODY = `**Asked**

> Make the yearly plan stand out

**Why**

Bets on direction 1.

| Before | After |
| --- | --- |
| <img src="${PICTURES}/before.png?raw=true" width="300" alt="The screen before"> | <img src="${PICTURES}/after.png?raw=true" width="300" alt="The screen after"> |

Made with Codual Variants.`;

const isDrawn = (id: string) => (snapshot: Snapshot) =>
  snapshot.details[id]?.screens["react-native"]?.[0]?.image != null;
const remoteBranches = (remote: string) => gitIn(remote, "branch", "--format=%(refname:short) %(objectname)");

/** A served workspace on a stand-in for GitHub, with one variant drawn and ready for a pull request. */
async function withVariant() {
  const served = await servedWorkspace();
  const github = await onGithub(served.app.repo);
  const stream = await served.snapshots();
  await served.post("/api/ask", explore(2));
  await stream.until((snapshot) => snapshot.asks.length === 1);
  await served.runs[0]!.accept(1, {
    [SCREEN_FILE]: "export default function PaywallScreen() { return 1; }\n",
  });
  await stream.until((snapshot) => isDrawn("run1/1")(snapshot) && isDrawn("original")(snapshot));
  return { ...served, github, stream, repo: served.app.repo };
}

describe("creating a pull request", () => {
  it("pushes only the design's branch, with its pictures in a second commit, and opens it into your branch", async () => {
    const { post, stream, github, repo } = await withVariant();
    const before = [gitIn(repo, "rev-parse", "HEAD"), gitIn(repo, "status", "--porcelain", "--branch")];
    gitIn(repo, "branch", "mine");
    gitIn(repo, "tag", "v1");
    expect((await post("/api/pull-request", VARIANT)).status).toBe(202);
    const done = await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect(done.pullRequests).toEqual({ "run1/1": { number: 12, url: PULL_URL, state: "open" } });
    expect(done.saved).toEqual({ "run1/1": BRANCH });

    const tip = gitIn(repo, "rev-parse", BRANCH);
    const main = gitIn(repo, "rev-parse", "main");
    expect(remoteBranches(github.remote)).toBe(`${BRANCH} ${tip}\nmain ${main}`);
    expect(gitIn(github.remote, "tag")).toBe("");
    expect(gitIn(repo, "log", "--format=%s", `main..${BRANCH}`)).toBe(
      "Design pictures: Direction 1\nDesign: Direction 1",
    );
    expect(gitIn(repo, "diff", "--name-only", `${BRANCH}~1`, BRANCH)).toBe(
      `.codual/${BRANCH}/after.png\n.codual/${BRANCH}/before.png`,
    );
    expect([gitIn(repo, "rev-parse", "HEAD"), gitIn(repo, "status", "--porcelain", "--branch")]).toEqual(
      before,
    );

    const calls = await github.calls();
    expect(calls.at(-1)).toEqual(
      ["pr", "create", "--repo", "github.com/acme/app", "--head", BRANCH, "--base", "main"].concat([
        "--title",
        "Design: Direction 1",
        "--body-file",
        "-",
      ]),
    );
    expect(calls.flat().filter((arg) => /force|delete|close|merge/.test(arg))).toEqual([]);
    expect(await github.body()).toBe(BODY.replaceAll("COMMIT", tip));
  });

  it("keeps the pull request a variant has, after a restart too, and opens no second one", async () => {
    const { post, stream, github, app, workDir, workspace } = await withVariant();
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect((await post("/api/pull-request", VARIANT)).status).toBe(202);
    await workspace.close();
    const reopened = await openWorkspace(app, workDir);
    await reopened.workspace.createPullRequest("run1/1");
    expect(reopened.workspace.snapshot().pullRequests).toEqual({
      "run1/1": { number: 12, url: PULL_URL, state: "open" },
    });
    expect((await github.calls()).filter(([, verb]) => verb === "create")).toHaveLength(1);
  });

  it("keeps whether to ask before pushing, for the project, after a restart too", async () => {
    const { post, stream, app, workDir, workspace } = await withVariant();
    expect(workspace.snapshot().project.asksBeforePullRequest).toBe(true);
    await post("/api/pull-request", { ...VARIANT, asksBeforePullRequest: false });
    const done = await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect(done.project.asksBeforePullRequest).toBe(false);
    await workspace.close();
    const reopened = await openWorkspace(app, workDir);
    expect(reopened.workspace.snapshot().project.asksBeforePullRequest).toBe(false);
  });

  describe("once its pull request is merged or closed", () => {
    /** A variant with an open pull request, and a way to ask GitHub about it again as it then says it is. */
    async function withPullRequest() {
      const made = await withVariant();
      await made.post("/api/pull-request", VARIANT);
      await made.stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
      const later = vi.spyOn(Date, "now");
      onTestFinished(() => later.mockRestore());
      let minutes = 0;
      const checkWhenGithubSays = async (state: string) => {
        await made.github.answer("state", state);
        minutes += 1;
        later.mockReturnValue(Date.now() + minutes * 60_000);
        await made.workspace.checkGithub();
        return made.workspace.snapshot().pullRequests["run1/1"];
      };
      const countCalls = async (verb: string) =>
        (await made.github.calls()).filter(([, called]) => called === verb).length;
      return { ...made, checkWhenGithubSays, countCalls };
    }

    it("keeps a merged one, marked merged, and refuses a second pull request for the design", async () => {
      const { post, checkWhenGithubSays, countCalls } = await withPullRequest();
      expect(await checkWhenGithubSays(JSON.stringify({ state: "MERGED" }))).toEqual({
        number: 12,
        url: PULL_URL,
        state: "merged",
      });
      const refused = await post("/api/pull-request", VARIANT);
      expect(refused.status).toBe(409);
      expect(await refused.text()).toBe("This design's pull request was merged.");
      expect(await countCalls("create")).toBe(1);
      // Merged is final: GitHub isn't asked about it again.
      const asked = await countCalls("view");
      await checkWhenGithubSays(JSON.stringify({ state: "OPEN" }));
      expect(await countCalls("view")).toBe(asked);
    });

    it("forgets one closed without merging, so the design can get a new one", async () => {
      const { post, stream, checkWhenGithubSays, countCalls } = await withPullRequest();
      expect(await checkWhenGithubSays(JSON.stringify({ state: "CLOSED" }))).toBeUndefined();
      await post("/api/pull-request", VARIANT);
      await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
      expect(await countCalls("create")).toBe(2);
    });

    it.each([
      ["GitHub gives no answer", "Not an answer"],
      ["it is in any other state", JSON.stringify({ state: "DRAFT" })],
      ["it is still open", JSON.stringify({ state: "OPEN" })],
    ])("changes nothing when %s", async (_what, said) => {
      const { checkWhenGithubSays } = await withPullRequest();
      expect(await checkWhenGithubSays(said)).toEqual({ number: 12, url: PULL_URL, state: "open" });
    });

    it("asks GitHub once when two pages open together", async () => {
      const { github, workspace, countCalls } = await withPullRequest();
      await github.answer("state", JSON.stringify({ state: "OPEN" }));
      vi.mocked(Date.now).mockReturnValue(Date.now() + 60_000);
      await Promise.all([workspace.checkGithub(), workspace.checkGithub()]);
      expect(await countCalls("view")).toBe(1);
    });

    it("reads a pull request saved before its state was kept as open", () => {
      expect(pullRequestSchema.parse({ number: 12, url: PULL_URL })).toMatchObject({ state: "open" });
    });
  });

  it("doesn't hold up Save as branch while it asks GitHub about pull requests", async () => {
    const { post, stream, github, workspace } = await withVariant();
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    await github.answer("slow-view");
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    const checking = workspace.checkGithub().then(() => "checked");
    await vi.waitFor(async () => expect((await github.calls()).flat()).toContain("view"));
    later.mockRestore();
    const saving = post("/api/use", VARIANT).then(() => "saved");
    expect(await Promise.race([checking, saving])).toBe("saved");
  });

  it("finishes asking GitHub before it closes, so nothing is saved after", async () => {
    const { post, stream, github, workspace } = await withVariant();
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    await github.answer("slow-view");
    await github.answer("state", JSON.stringify({ state: "CLOSED" }));
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    let isChecked = false;
    void workspace.checkGithub().then(() => {
      isChecked = true;
    });
    await workspace.close();
    later.mockRestore();
    expect(isChecked).toBe(true);
    expect(workspace.snapshot().pullRequests).toEqual({});
  });

  it("takes the pull request its branch already has on GitHub, pushing and opening nothing", async () => {
    const { post, stream, github } = await withVariant();
    const theirs = { number: 7, url: "https://github.com/acme/app/pull/7" };
    await github.answer("listed", JSON.stringify([theirs]));
    await post("/api/pull-request", VARIANT);
    const done = await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect(done.pullRequests).toEqual({ "run1/1": { ...theirs, state: "open" } });
    const calls = await github.calls();
    expect(calls.map(([, verb]) => verb)).toEqual(["token", "list"]);
    // One merged or closed isn't the design's any more: only an open one is taken.
    expect(calls.at(-1)?.join(" ")).toContain("--state open");
    expect(remoteBranches(github.remote)).not.toContain("design/");
  });

  it("refuses when your branch isn't on GitHub, or none is checked out, and pushes nothing", async () => {
    const { post, github, repo } = await withVariant();
    gitIn(repo, "checkout", "--quiet", "-b", "feature");
    const unpushed = await post("/api/pull-request", VARIANT);
    expect(unpushed.status).toBe(409);
    expect(await unpushed.text()).toBe(
      "feature isn't on GitHub yet. Push it, then create the pull request again.",
    );
    gitIn(repo, "checkout", "--quiet", "--detach");
    expect(await (await post("/api/pull-request", VARIANT)).text()).toContain("No branch is checked out");
    expect(remoteBranches(github.remote)).not.toContain("design/");
    // Refused before saving, so no branch is left behind.
    expect(gitIn(repo, "branch", "--list", "design/*")).toBe("");
  });

  it("says what a pull request would push and where, as things are now", async () => {
    const { post, stream, repo } = await withVariant();
    const plan = async () => (await post("/api/pull-request/plan", VARIANT)).json();
    expect(await plan()).toEqual({ branch: BRANCH, repo: "acme/app", base: "main" });
    // A taken name gets a number, which the plan says.
    gitIn(repo, "branch", BRANCH);
    expect(await plan()).toMatchObject({ branch: `${BRANCH}-2` });
    await post("/api/use", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.saved);
    gitIn(repo, "branch", `${BRANCH}-3`);
    expect(await plan()).toMatchObject({ branch: `${BRANCH}-2` });
    gitIn(repo, "checkout", "--quiet", "--detach");
    const refused = await post("/api/pull-request/plan", VARIANT);
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("No branch is checked out");
  });

  it("refuses when another branch is checked out than the one the page showed", async () => {
    const { post, github, repo } = await withVariant();
    gitIn(repo, "checkout", "--quiet", "-b", "feature");
    gitIn(repo, "push", "--quiet", "origin", "feature");
    const refused = await post("/api/pull-request", { ...VARIANT, base: "main" });
    expect(await refused.text()).toBe(
      "Your project is on feature now, not main. Create the pull request again.",
    );
    expect(gitIn(repo, "branch", "--list", "design/*")).toBe("");
    expect((await github.calls()).flat()).not.toContain("create");
  });

  it("refuses when the branch would have another name than the one the page showed", async () => {
    const { post, github, repo } = await withVariant();
    gitIn(repo, "branch", BRANCH);
    const mine = gitIn(repo, "rev-parse", BRANCH);
    const refused = await post("/api/pull-request", { ...VARIANT, branch: BRANCH, base: "main" });
    expect(await refused.text()).toBe(
      `The branch would be ${BRANCH}-2 now, not ${BRANCH}. Create the pull request again.`,
    );
    expect(gitIn(repo, "branch", "--list", "design/*", "--format=%(refname:short) %(objectname)")).toBe(
      `${BRANCH} ${mine}`,
    );
    expect((await github.calls()).flat()).not.toContain("create");
  });

  it("still asks GitHub about pull requests after a plan checked the project anew", async () => {
    const { post, stream, github, workspace } = await withVariant();
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    await workspace.planPullRequest("run1/1");
    await workspace.checkGithub();
    later.mockRestore();
    expect((await github.calls()).map(([, verb]) => verb)).toContain("view");
  });

  it.each([
    ["a script", "javascript:alert(1)//github.com/acme/app/pull/12"],
    ["another site", "https://example.com/acme/app/pull/12"],
  ])("refuses %s as the address of the pull request it made", async (_what, address) => {
    const { post, github, workspace } = await withVariant();
    await github.answer("created", address);
    const refused = await post("/api/pull-request", VARIANT);
    expect(await refused.text()).toContain("couldn't be read");
    expect(workspace.snapshot().pullRequests).toEqual({});
  });

  it("never forces: a different branch of that name on GitHub stays, and the refusal is plain", async () => {
    const { post, github, repo } = await withVariant();
    gitIn(repo, "commit", "--quiet", "--allow-empty", "-m", "Theirs");
    gitIn(repo, "push", "--quiet", "origin", `HEAD:refs/heads/${BRANCH}`);
    gitIn(repo, "reset", "--quiet", "--hard", "HEAD~1");
    const theirs = remoteBranches(github.remote);
    const refused = await post("/api/pull-request", VARIANT);
    expect(await refused.text()).toBe(
      "GitHub already has a different branch with this name, so it wasn't pushed.",
    );
    expect(remoteBranches(github.remote)).toBe(theirs);
  });

  it.each([
    [
      "its last line, with any token hidden",
      "error\nGraphQL: bad credentials for ghp_abc123",
      "GitHub said: GraphQL: bad credentials for [hidden]",
    ],
    [
      "that GitHub is limiting requests",
      "API rate limit exceeded for user",
      "GitHub is limiting requests right now. Try again in a few minutes.",
    ],
  ])("says why gh failed: %s", async (_what, said, reason) => {
    const { post, stream, github, workspace, repo } = await withVariant();
    await github.answer("fail", said);
    const refused = await post("/api/pull-request", VARIANT);
    expect(refused.status).toBe(409);
    // The branch is on GitHub by then, which the refusal says, and its save has no Undo.
    expect(await refused.text()).toBe(`${BRANCH} was pushed, but the pull request wasn't opened. ${reason}`);
    expect(workspace.snapshot()).toMatchObject({
      pullRequests: {},
      saved: { "run1/1": BRANCH },
      undoableSave: null,
    });
    expect((await post("/api/use/undo", VARIANT)).status).toBe(409);

    // Asked again, it goes on from where it stopped: the same branch, as pushed, and one pull request.
    const pushed = remoteBranches(github.remote);
    await rm(path.join(github.bin, "fail"));
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect(remoteBranches(github.remote)).toBe(pushed);
    expect(gitIn(repo, "branch", "--list", "design/*", "--format=%(refname:short)")).toBe(BRANCH);
  });

  it("pushes no tag, whatever git is set to follow", async () => {
    const { post, stream, github, repo } = await withVariant();
    gitIn(repo, "config", "push.followTags", "true");
    gitIn(repo, "tag", "--annotate", "v1", "-m", "Release");
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect(gitIn(github.remote, "tag")).toBe("");
  });

  it("refuses to publish commits of yours that GitHub doesn't have yet", async () => {
    const { post, github, repo } = await withVariant();
    gitIn(repo, "commit", "--quiet", "--allow-empty", "-m", "Not pushed yet");
    const refused = await post("/api/pull-request", VARIANT);
    expect(refused.status).toBe(409);
    expect(await refused.text()).toBe("Push main first: it has commits GitHub doesn't have yet.");
    expect(remoteBranches(github.remote)).not.toContain("design/");
    expect(gitIn(repo, "branch", "--list", "design/*")).toBe("");
    expect((await github.calls()).map(([, verb]) => verb)).toEqual(["token"]);
  });

  it("refuses when the project pushes to another address than it fetches from", async () => {
    const { post, github, repo } = await withVariant();
    gitIn(repo, "config", "remote.origin.pushurl", "https://github.com/someone/else.git");
    expect(await (await post("/api/pull-request", VARIANT)).text()).toContain("pushes to another address");
    expect(remoteBranches(github.remote)).not.toContain("design/");
  });

  it("notifies nobody and links no issue from the name, the ask or the why", async () => {
    const served = await servedWorkspace();
    const github = await onGithub(served.app.repo);
    const stream = await served.snapshots();
    await served.post("/api/ask", { ...explore(2), text: "As @sam said\nfixes #12" });
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await served.runs[0]!.accept(1, {
      [SCREEN_FILE]: "export default function PaywallScreen() { return 1; }\n",
    });
    await stream.until(isDrawn("run1/1"));
    await served.post("/api/rename", { screen: SCREEN_ID, ...VARIANT, name: "Plans for @sam #3" });
    await served.post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect((await github.calls()).at(-1)).toContain("Design: Plans for @\u200Bsam #\u200B3");
    const body = await github.body();
    expect(body).toContain("> As @\u200Bsam said\n> fixes #\u200B12");
    expect(body).not.toMatch(/[@#](?!\u200B)/);
  });

  it("leaves the pictures out, saying why, while the design's branch is checked out in another worktree", async () => {
    const { post, stream, github, repo } = await withVariant();
    await post("/api/use", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.saved);
    const design = gitIn(repo, "rev-parse", BRANCH);
    gitIn(repo, "worktree", "add", "--quiet", path.join(await tempDir(), "elsewhere"), BRANCH);
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect(await github.body()).toContain(`The pictures were left out, because ${BRANCH} was checked out.`);
    expect(gitIn(repo, "rev-parse", BRANCH)).toBe(design);
  });

  it("never moves a branch the design's branch was made to point at", async () => {
    const { post, stream, github, repo } = await withVariant();
    await post("/api/use", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.saved);
    gitIn(repo, "branch", "mine", BRANCH);
    gitIn(repo, "push", "--quiet", "origin", "mine");
    gitIn(repo, "symbolic-ref", `refs/heads/${BRANCH}`, "refs/heads/mine");
    const mine = gitIn(repo, "rev-parse", "mine");
    await post("/api/pull-request", VARIANT);
    expect(gitIn(repo, "rev-parse", "mine")).toBe(mine);
    expect(remoteBranches(github.remote)).toContain(`mine ${mine}`);
  });

  it("refuses an answer from gh that isn't a pull request", async () => {
    const { post, github, workspace } = await withVariant();
    await github.answer("listed", JSON.stringify([{ number: "12", url: "not an address" }]));
    const refused = await post("/api/pull-request", VARIANT);
    expect(await refused.text()).toContain("couldn't be read");
    await github.answer("listed", "Not JSON at all");
    expect(await (await post("/api/pull-request", VARIANT)).text()).toBe(
      "GitHub's answer about the pull request couldn't be read. Look for it on GitHub.",
    );
    expect(workspace.snapshot().pullRequests).toEqual({});
  });

  it("says why the remote turned git down, sign-in apart from the network, with nothing secret", () => {
    const said = (words: string) => remoteRefusal(new Error(words)).message;
    expect(said("fatal: Authentication failed for 'https://github.com/acme/app.git/'")).toContain("sign-in");
    expect(said("git@github.com: Permission denied (publickey).")).toContain("sign-in");
    expect(said("remote: Invalid credentials")).toContain("sign-in");
    expect(said("fatal: unable to access: Could not resolve host: github.com")).toContain("couldn't reach");
    expect(said("fatal: repository 'https://sam:hunter2@example.com/x.git/' not found")).toBe(
      "GitHub said: fatal: repository 'https://[hidden]@example.com/x.git/' not found",
    );
  });

  it("says git's own failure, not a line printed after it", () => {
    const pushed = [
      "git push failed: error: RPC failed; HTTP 400 curl 22 The requested URL returned error: 400",
      "send-pack: unexpected disconnect while reading sideband packet",
      "fatal: the remote end hung up unexpectedly",
      "Everything up-to-date",
    ].join("\n");
    expect(remoteRefusal(new Error(pushed)).message).toBe(
      "GitHub said: fatal: the remote end hung up unexpectedly",
    );
  });

  it("says in words when there is no picture, and commits none", async () => {
    const { post, stream, github, workDir, repo } = await withVariant();
    await rm(path.join(workDir, "previews"), { recursive: true });
    await post("/api/pull-request", VARIANT);
    await stream.until((snapshot) => "run1/1" in snapshot.pullRequests);
    expect(await github.body()).toContain("| No picture. | No picture. |");
    expect(await github.body()).not.toContain("<img");
    expect(gitIn(repo, "log", "--format=%s", `main..${BRANCH}`)).toBe("Design: Direction 1");
    // A branch with a pull request is never Codual's to delete, even right after saving it.
    expect((await post("/api/use/undo", VARIANT)).status).toBe(409);
    expect(gitIn(repo, "branch", "--list", BRANCH)).not.toBe("");
  });

  it("refuses, saving no branch, when the project isn't on GitHub", async () => {
    const served = await servedWorkspace();
    const stream = await served.snapshots();
    await served.post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    await served.runs[0]!.accept(1, {
      [SCREEN_FILE]: "export default function PaywallScreen() { return 1; }\n",
    });
    await stream.until(isDrawn("run1/1"));
    const refused = await served.post("/api/pull-request", VARIANT);
    expect(await refused.text()).toBe("This project has no origin remote.");
    expect(gitIn(served.app.repo, "branch", "--list", "design/*")).toBe("");
  });
});
