import type { VarianceSnapshot, VarianceSource } from "@variance/react";
import { API, snapshotSchema } from "../api.js";

const LOST = "Lost the connection to Variance. Start it again in your terminal, then reload this page.";
const NOT_SIGNED_IN = "Open the link Variance printed in your terminal to see your app here.";

/**
 * The workspace's source over the local server: snapshots arrive on an event stream, and actions are posted.
 * Resolves with the first snapshot; rejects when the page isn't signed in to a running Variance.
 */
export function connectSource(): Promise<VarianceSource> {
  return new Promise((resolve, reject) => {
    const events = new EventSource(API.events);
    let connected: ReturnType<typeof sourceFrom> | undefined;
    events.onmessage = (message: MessageEvent<string>) => {
      const snapshot = snapshotSchema.parse(JSON.parse(message.data));
      if (connected !== undefined) return connected.publish(snapshot);
      connected = sourceFrom(snapshot);
      resolve(connected.source);
    };
    events.onerror = () => {
      if (connected !== undefined) return connected.fail(LOST);
      events.close();
      reject(new Error(NOT_SIGNED_IN));
    };
  });
}

function sourceFrom(first: VarianceSnapshot) {
  let current = first;
  const listeners = new Set<() => void>();
  const publish = (next: VarianceSnapshot) => {
    current = next;
    for (const listener of listeners) listener();
  };
  const fail = (error: string) => publish({ ...current, error });
  const post = (url: string, body: unknown) => {
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(async (response) => {
        if (!response.ok) fail(await response.text());
      })
      .catch(() => fail(LOST));
  };
  const source: VarianceSource = {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    snapshot: () => current,
    open: (screen) => post(API.open, { screen }),
    ask: (request) => post(API.ask, request),
    pick: (variant) => post(API.pick, { variant }),
    use: (variant) => post(API.use, { variant }),
  };
  return { source, publish, fail };
}
