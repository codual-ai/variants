import type { VariantsSnapshot, VariantsSource } from "@codual/variants-react";
import { API, PAGE_STREAM, REFUSED, snapshotSchema } from "../api.js";
import { findFor } from "./find-source.js";
import { postJson } from "./http.js";

const LOST = "Lost the connection to Codual. Start it again in your terminal, then reload this page.";
const NOT_SIGNED_IN = "Open the link Codual printed in your terminal to see your app here.";

/**
 * The workspace's source over the local server: snapshots arrive on an event stream, and actions are posted.
 * Resolves with the first snapshot; rejects when the page isn't signed in to a running Codual.
 */
export function connectSource(): Promise<VariantsSource> {
  return new Promise((resolve, reject) => {
    const page = crypto.randomUUID();
    const events = new EventSource(`${API.events}?${PAGE_STREAM}=${page}`);
    let connected: ReturnType<typeof sourceFrom> | undefined;
    // A reconnected stream is a new page to the server, so it hears again which variant this page shows.
    events.onopen = () => connected?.viewAgain();
    events.onmessage = (message: MessageEvent<string>) => {
      const snapshot = snapshotSchema.parse(JSON.parse(message.data));
      if (connected !== undefined) return connected.publish(snapshot);
      connected = sourceFrom(snapshot, page, snapshot.project.canFind);
      resolve(connected.source);
    };
    events.onerror = () => {
      if (connected !== undefined) return connected.fail(LOST);
      events.close();
      reject(new Error(NOT_SIGNED_IN));
    };
  });
}

function sourceFrom(first: VariantsSnapshot, page: string, canFind: boolean) {
  let current = first;
  const listeners = new Set<() => void>();
  const publish = (next: VariantsSnapshot) => {
    current = next;
    for (const listener of listeners) listener();
  };
  const fail = (error: string) => publish({ ...current, error });
  let viewed: { screen: string; variant: string } | undefined;
  const post = (url: string, body: unknown) => {
    postJson(url, body)
      .then(async (response) => {
        // A refused action's reason arrives in a snapshot, in order with the others; only other failures show here.
        if (!response.ok && response.status !== REFUSED) fail(await response.text());
      })
      .catch(() => fail(LOST));
  };
  const source: VariantsSource = {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    snapshot: () => current,
    open: (screen) => post(API.open, { screen }),
    ask: (request) => post(API.ask, request),
    pick: (variant) => post(API.pick, { variant }),
    use: (variant) => post(API.use, { variant }),
    retryPreview: (variant) => post(API.retryPreview, { variant }),
    diffUrl: (variant) => `${API.diff}?variant=${encodeURIComponent(variant)}`,
    stop: (ask) => post(API.stop, { ask }),
    undoUse: (variant) => post(API.undoUse, { variant }),
    view: (screen, variant) => {
      viewed = { screen, variant };
      post(API.view, { page, screen, variant });
    },
    fix: (aspect, isFixed) => post(API.fixed, { aspect, fixed: isFixed }),
    ...findFor(canFind),
  };
  const viewAgain = () => {
    if (viewed !== undefined) source.view(viewed.screen, viewed.variant);
  };
  return { source, publish, fail, viewAgain };
}
