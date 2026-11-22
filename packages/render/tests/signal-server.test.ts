import { afterEach, describe, expect, it } from "vitest";
import { type SignalServer, startSignalServer } from "../src/signal-server.js";

const servers: SignalServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function server() {
  const started = await startSignalServer();
  servers.push(started);
  return started;
}

const post = (signals: SignalServer, body: unknown) =>
  fetch(signals.url, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

describe("the signal server", () => {
  it("resolves when the app reports this exact render, ignoring signals for other renders", async () => {
    const signals = await server();
    const waiting = signals.expect("compact-1", 2_000);
    let settled = false;
    void waiting.rendered.then(() => {
      settled = true;
    });
    await post(signals, { renderId: "warm-up", status: "rendered" });
    expect(settled).toBe(false);
    await post(signals, { renderId: "compact-1", status: "rendered" });
    await waiting.rendered;
  });

  it("serves the published request to a host that polls for it, and nothing before one is published", async () => {
    const signals = await server();
    expect((await fetch(signals.requestUrl)).status).toBe(204);
    signals.publish({ variant: "compact", renderId: "compact-1" });
    expect(await (await fetch(signals.requestUrl)).json()).toEqual({
      variant: "compact",
      renderId: "compact-1",
    });
  });

  it("rejects with the app's error for this render", async () => {
    const signals = await server();
    const waiting = signals.expect("compact-1", 2_000);
    await post(signals, { renderId: "compact-1", status: "error", message: "Plans failed to load" });
    await expect(waiting.rendered).rejects.toThrow("Plans failed to load");
  });

  it("rejects at once on a compile error from the render shown before, without terminal color codes", async () => {
    const signals = await server();
    const launch = signals.expect("launch-1", 2_000);
    await post(signals, { renderId: "launch-1", status: "rendered" });
    await launch.rendered;
    const waiting = signals.expect("compact-1", 60_000);
    const message = "\u001b[31mSyntaxError\u001b[39m: Unexpected token";
    await post(signals, { renderId: "launch-1", status: "compile-error", message });
    await expect(waiting.rendered).rejects.toThrow(/^SyntaxError: Unexpected token$/);
  });

  it("ignores a stale compile error from an older render until the deadline", async () => {
    const signals = await server();
    for (const renderId of ["launch-1", "compact-1"]) {
      const shown = signals.expect(renderId, 2_000);
      await post(signals, { renderId, status: "rendered" });
      await shown.rendered;
    }
    // A late error from the older render must not make that render look like the one on screen.
    await post(signals, { renderId: "launch-1", status: "compile-error", message: "Old syntax error" });
    const waiting = signals.expect("midnight-2", 150);
    let settled = false;
    void waiting.rendered.catch(() => {
      settled = true;
    });
    await post(signals, { renderId: "launch-1", status: "compile-error", message: "Old syntax error" });
    expect(settled).toBe(false);
    await expect(waiting.rendered).rejects.toThrow("The screen didn't render: Old syntax error.");
  });

  it("reports an earlier render's error only if this render never arrives", async () => {
    const signals = await server();
    const waiting = signals.expect("compact-1", 100);
    await post(signals, { renderId: "warm-up", status: "error", message: "Stale failure" });
    await expect(waiting.rendered).rejects.toThrow("The screen didn't render: Stale failure.");
  });

  it("gives up after the deadline when no signal comes", async () => {
    const signals = await server();
    await expect(signals.expect("compact-1", 50).rendered).rejects.toThrow(/no "rendered" signal/);
  });

  it("refuses signals that don't match the schema", async () => {
    const signals = await server();
    expect((await post(signals, "not json")).status).toBe(400);
    expect((await post(signals, { renderId: "a", status: "done" })).status).toBe(400);
    expect((await post(signals, { renderId: "a", status: "rendered" })).status).toBe(204);
  });

  it("waits for one render at a time, and a cancelled wait frees the slot", async () => {
    const signals = await server();
    const first = signals.expect("compact-1", 2_000);
    expect(() => signals.expect("midnight-2", 2_000)).toThrow(/already waiting/);
    first.cancel();
    const second = signals.expect("midnight-2", 2_000);
    first.cancel();
    await post(signals, { renderId: "midnight-2", status: "rendered" });
    await second.rendered;
  });
});
