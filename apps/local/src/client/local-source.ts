import type { ActionOutcome, PlanOutcome, VariantsSnapshot, VariantsSource } from "@codual/variants-react";
import { API, pullRequestPlanSchema, REFUSED, snapshotSchema, startedAskSchema } from "../api.js";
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
  /** Asks what a pull request for a variant would push, and where; a refusal comes back with why, said nowhere else. */
  const planPullRequest = (variant: string): Promise<PlanOutcome> =>
    postJson(API.planPullRequest, { variant })
      .then(async (response): Promise<PlanOutcome> => {
        if (!response.ok) return { ok: false, reason: await response.text() };
        return { ok: true, plan: pullRequestPlanSchema.parse(await response.json()) };
      })
      .catch(() => ({ ok: false, reason: LOST }));
  let onPhone: { screen: string; variant: string } | undefined;
  let toSay: typeof onPhone;
  let isSaying = false;
  /**
   * Says what is on the phone one at a time, so the last one said is the last to arrive: only the newest, and only
   * from the window in use, so an idle window's late pick never overwrites it. A refused one says why.
   */
  const reportShownDesign = async () => {
    if (isSaying) return;
    isSaying = true;
    for (let next = toSay; next !== undefined; next = toSay) {
      toSay = undefined;
      if (!document.hasFocus()) continue;
      const outcome = await send(API.pick, next);
      if (!outcome.ok) fail(outcome.reason);
    }
    isSaying = false;
  };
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
      toSay = onPhone;
      void reportShownDesign();
    },
    use: (variant) => send(API.use, { variant }),
    undoUse: (variant) => send(API.undoUse, { variant }),
    createPullRequest: (variant, options) => send(API.pullRequest, { variant, ...options }),
    planPullRequest,
    retryPreview: (variant) => post(API.retryPreview, { variant }),
    fixCrash: (variant) => send(API.fixCrash, { variant }),
    diffUrl: (variant) => `${API.diff}?variant=${encodeURIComponent(variant)}`,
    stop: (askId) => send(API.stop, { ask: askId }),
    startQueue: (askId) => send(API.startQueue, { ask: askId }),
    unqueue: (askId) => send(API.unqueue, { ask: askId }),
    dismissEmptyAsk: (askId) => post(API.dismissEmptyAsk, { ask: askId }),
    rename: (screen, variant, name) => send(API.rename, { screen, variant, name }),
    star: (screen, variant, starred) => send(API.star, { screen, variant, starred }),
    archive: (screen, rounds, archived) => send(API.archive, { screen, rounds, archived }),
    fix: (aspect, isFixed) => post(API.fixed, { aspect, fixed: isFixed }),
    ...findFor(canFind),
  };
  const sayAgain = () => {
    toSay = onPhone;
    void reportShownDesign();
  };
  return { source, publish, fail, sayAgain };
}
