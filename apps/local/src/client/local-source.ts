import type { VariantsSource } from "@codual/variants-react";
import { API, snapshotSchema } from "../api.js";
import { findFor } from "./find-source.js";
import { postJson } from "./http.js";
import { type ConnectedSource, variantsActions, type WorkspaceTransport } from "./workspace-source.js";

const LOST = "Lost the connection to Codual. Start it again in your terminal, then reload this page.";
const NOT_SIGNED_IN = "Open the link Codual printed in your terminal to see your app here.";

/** The page's way to the local server: actions are posted to it, and only the window in focus says what's shown. */
const HTTP: WorkspaceTransport = {
  post: async (path, body) => {
    const response = await postJson(path, body);
    return { status: response.status, body: await response.text() };
  },
  isInUse: () => document.hasFocus(),
};

/**
 * The workspace's source over the local server: snapshots arrive on an event stream, and actions are posted.
 * Resolves with the first snapshot; rejects when the page isn't signed in to a running Codual.
 */
export function connectSource(): Promise<VariantsSource> {
  return new Promise((resolve, reject) => {
    const events = new EventSource(API.events);
    let connected: ConnectedSource | undefined;
    // What was said while the connection was lost never arrived.
    events.onopen = () => connected?.sayAgain();
    events.onmessage = (message: MessageEvent<string>) => {
      const snapshot = snapshotSchema.parse(JSON.parse(message.data));
      if (connected !== undefined) return connected.publish(snapshot);
      connected = variantsActions(snapshot, HTTP, LOST);
      resolve({
        ...connected.source,
        diffUrl: (variant) => `${API.diff}?variant=${encodeURIComponent(variant)}`,
        ...findFor(snapshot.project.canFind),
      });
    };
    events.onerror = () => {
      if (connected !== undefined) return connected.fail(LOST);
      events.close();
      reject(new Error(NOT_SIGNED_IN));
    };
  });
}
