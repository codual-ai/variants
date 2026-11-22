import { describe, expect, it } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { explore, fakeFacts, KEEP_TEXT, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { appRepo, openWorkspace, servedWorkspace, snapshotWhere } from "./helpers/served.js";

describe("what stays fixed and what the page shows", () => {
  it("keeps Fixed and the variant the page shows for each screen apart", async () => {
    const facts = fakeFacts();
    const [paywall] = facts.screens();
    const other = { ...paywall!, id: "react-native:src/Other.tsx#Other", name: "Other" };
    const { post, snapshots } = await servedWorkspace({ ...facts, screens: () => [paywall!, other] });
    const stream = await snapshots();
    const free = { layout: false, look: false, text: false, journey: false };
    for (const aspect of ["look", "text", "journey"]) await post("/api/fixed", { aspect, fixed: false });
    await post("/api/view", { variant: "original" });
    await post("/api/open", { screen: other.id });
    const opened = await stream.until((snapshot) => snapshot.screen === other.id);
    expect(opened.fixed).toEqual({ layout: false, look: true, text: true, journey: true });
    await post("/api/open", { screen: SCREEN_ID });
    expect((await stream.until((snapshot) => snapshot.screen === SCREEN_ID)).fixed).toEqual(free);
  });

  it("keeps Fixed per screen, set by the page or by an ask", async () => {
    const { post, snapshots } = await servedWorkspace();
    const stream = await snapshots();
    expect((await stream.until(() => true)).fixed).toEqual({
      layout: false,
      look: true,
      text: true,
      journey: true,
    });
    const free = { layout: false, look: false, text: false, journey: false };
    for (const aspect of ["look", "text", "journey"]) await post("/api/fixed", { aspect, fixed: false });
    expect((await stream.until((snapshot) => !snapshot.fixed.journey)).fixed).toEqual(free);
    await post("/api/ask", explore(2));
    expect((await stream.until((snapshot) => snapshot.asks.length === 1)).fixed).toEqual(KEEP_TEXT);
  });

  it("keeps Fixed as it was when an ask's run can't start", async () => {
    const { post, snapshots } = await servedWorkspace(undefined, async () => {
      throw new Error("The agent isn't installed.");
    });
    const stream = await snapshots();
    const before = (await stream.until(() => true)).fixed;
    const refused = await post("/api/ask", explore(2));
    expect(refused.status).toBe(409);
    expect(await refused.text()).toBe("The agent isn't installed.");
    expect((await stream.until((snapshot) => snapshot.error !== null)).fixed).toEqual(before);
  });

  it("asks from outside the page grow from the variant the page shows, until it closes", async () => {
    const { post, call, snapshots, runs } = await servedWorkspace();
    const stream = await snapshots();
    await post("/api/ask", explore(2));
    await stream.until((snapshot) => snapshot.asks.length === 1);
    const page = await call("/api/events?page");
    const secondPage = await call("/api/events?page");
    await post("/api/view", { variant: "run1/1" });
    expect((await stream.until((snapshot) => snapshot.error === null)).viewing).toBe("original");
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 9; }\n" });
    await stream.until((snapshot) => snapshot.viewing === "run1/1");
    expect((await post("/api/view", { variant: "elsewhere" })).status).toBe(409);
    await secondPage.body?.cancel();
    await post("/api/fixed", { aspect: "layout", fixed: true });
    expect((await stream.until((snapshot) => snapshot.fixed.layout)).viewing).toBe("run1/1");
    await page.body?.cancel();
    expect((await stream.until((snapshot) => snapshot.viewing === "original")).tree.current).toBe("original");
  });
});

describe("reopening Variance", () => {
  it("shows earlier rounds, and fails variants that were still drafting when it stopped", async () => {
    const app = await appRepo();
    const workDir = await tempDir();
    const first = await openWorkspace(app, workDir);
    const asked = snapshotWhere(first.workspace, (snapshot) => snapshot.asks.length === 1);
    first.workspace.ask(explore(2) as Parameters<typeof first.workspace.ask>[0]);
    await asked;
    await first.runs[0]!.accept(1, {
      [SCREEN_FILE]: "export default function PaywallScreen() { return 5; }\n",
    });
    expect(first.workspace.snapshot().details["run1/1"]?.seconds).not.toBeNull();
    await first.workspace.close();

    const reopened = (await openWorkspace(app, workDir)).workspace.snapshot();
    expect(reopened.asks.map((ask) => ask.text)).toEqual(["Make the yearly plan stand out"]);
    expect(reopened.tree.variants.map((variant) => variant.status.state)).toEqual([
      "built",
      "accepted",
      "failed",
    ]);
    expect(reopened.asks[0]?.seconds).not.toBeNull();
    expect(reopened.fixed).toEqual(KEEP_TEXT);
  });
});
