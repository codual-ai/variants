import type { ActionOutcome, VariantsSnapshot, VariantsSource } from "@codual/variants-react";
import { API, REFUSED, snapshotSchema, startedAskSchema } from "../api.js";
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
    const events = new EventSource(API.events);
    let connected: ReturnType<typeof sourceFrom> | undefined;
    // What was said while the connection was lost never arrived.
    events.onopen = () => connected?.sayAgain();
    events.onmessage = (message: MessageEvent<string>) => {
      const snapshot = snapshotSchema.parse(JSON.parse(message.data));
      if (connected !== undefined) return connected.publish(snapshot);
      connected = sourceFrom(snapshot, snapshot.project.canFind);
      resolve(connected.source);
    };
    events.onerror = () => {
      if (connected !== undefined) return connected.fail(LOST);
      events.close();
      reject(new Error(NOT_SIGNED_IN));
    };
  });
}

function sourceFrom(first: VariantsSnapshot, canFind: boolean) {
  let current = first;
  const listeners = new Set<() => void>();
  const publish = (next: VariantsSnapshot) => {
    current = next;
    for (const listener of listeners) listener();
  };
  const fail = (error: string) => publish({ ...current, error });
  /**
   * Posts an action and resolves with how it went, read from the answer by `done` when it was taken; a refused
   * action's reason also arrives in a snapshot, in order with the others, so only other failures are shown here.
   */
  const send = (
    url: string,
    body: unknown,
    done: (response: Response) => Promise<ActionOutcome> = async () => ({ ok: true }),
  ): Promise<ActionOutcome> =>
    postJson(url, body)
      .then(async (response): Promise<ActionOutcome> => {
        if (response.ok) return done(response);
        const reason = await response.text();
        if (response.status !== REFUSED) fail(reason);
        return { ok: false, reason };
      })
      .catch(() => {
        fail(LOST);
        return { ok: false, reason: LOST };
      });
  const post = (url: string, body: unknown) => void send(url, body);
  /** Asks, resolving with the id of the ask it started. */
  const ask = (request: unknown) =>
    send(API.ask, request, async (response) => ({
      ok: true,
      askId: startedAskSchema.parse(await response.json()).id,
    }));
  /** Picks go one at a time, so the last one sent is the last to arrive. */
  let picking: Promise<unknown> = Promise.resolve();
  let onPhone: { screen: string; variant: string } | undefined;
  const source: VariantsSource = {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    snapshot: () => current,
    open: (screen) => post(API.open, { screen }),
    ask,
    pick: (screen, variant) => {
      onPhone = { screen, variant };
      picking = picking.then(() => send(API.pick, { screen, variant }));
    },
    use: (variant) => send(API.use, { variant }),
    retryPreview: (variant) => post(API.retryPreview, { variant }),
    diffUrl: (variant) => `${API.diff}?variant=${encodeURIComponent(variant)}`,
    stop: (askId) => send(API.stop, { ask: askId }),
    dismissEmptyAsk: (askId) => post(API.dismissEmptyAsk, { ask: askId }),
    undoUse: (variant) => send(API.undoUse, { variant }),
    rename: (screen, variant, name) => send(API.rename, { screen, variant, name }),
    fix: (aspect, isFixed) => post(API.fixed, { aspect, fixed: isFixed }),
    ...findFor(canFind),
  };
  const sayAgain = () => {
    // Only the window in use says what is on the phone.
    if (onPhone !== undefined && document.hasFocus()) source.pick(onPhone.screen, onPhone.variant);
  };
  return { source, publish, fail, sayAgain };
}
