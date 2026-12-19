import type { ActionOutcome, PlanOutcome, VariantsSnapshot, VariantsSource } from "@codual/variants-react";
import { API, pullRequestPlanSchema, REFUSED, startedAskSchema } from "../api.js";

/** An action's answer from the workspace: its HTTP status and its body. */
export interface Answer {
  readonly status: number;
  readonly body: string;
}

/** How a source reaches the workspace's local API: the page over HTTP, or another program through its own. */
export interface WorkspaceTransport {
  /** Posts an action to one of the API's paths; rejects only when the workspace can't be reached. */
  post(path: string, body: unknown): Promise<Answer>;
  /** Whether this window is the one in use, so only it says what's on the phone. */
  isInUse(): boolean;
}

/** What a source does once it has the snapshots: its actions, and how new snapshots and failures reach it. */
export interface ConnectedSource {
  readonly source: VariantsSource;
  /** Shows a newer snapshot. */
  publish(snapshot: VariantsSnapshot): void;
  /** Shows why something failed, above the ask box. */
  fail(error: string): void;
  /** Says again what's on the phone, after a lost connection is back. */
  sayAgain(): void;
}

const isOk = ({ status }: Answer) => status >= 200 && status < 300;

/** Reads a taken action's answer with `read`; an answer it can't read counts as one that wasn't. */
function readAnswer<T>(answer: Answer, read: (body: unknown) => T): T | { readonly unreadable: string } {
  try {
    return read(JSON.parse(answer.body));
  } catch {
    return { unreadable: "Codual answered in a way it can't read. Try again." };
  }
}

/**
 * The workspace's source over its local API, from its first snapshot: the snapshots come from the caller, and each
 * action is posted through `transport`. A connection that fails says `lost` above the ask box.
 */
export function variantsActions(
  first: VariantsSnapshot,
  transport: WorkspaceTransport,
  lost: string,
): ConnectedSource {
  let current = first;
  const listeners = new Set<() => void>();
  const publish = (next: VariantsSnapshot) => {
    current = next;
    for (const listener of listeners) listener();
  };
  const fail = (error: string) => publish({ ...current, error });
  /** Posts through the transport; one that throws counts as one that couldn't reach the workspace. */
  const postSafely = (path: string, body: unknown): Promise<Answer> => {
    try {
      return transport.post(path, body);
    } catch (error) {
      return Promise.reject(error);
    }
  };
  /**
   * Posts an action and resolves with how it went, read from the answer by `done` when it was taken; a refused
   * action's reason also arrives in a snapshot, in order with the others, so only other failures are shown here.
   */
  const send = (
    path: string,
    body: unknown,
    done: (answer: Answer) => ActionOutcome = () => ({ ok: true }),
  ): Promise<ActionOutcome> =>
    postSafely(path, body).then(
      (answer): ActionOutcome => {
        if (isOk(answer)) return done(answer);
        if (answer.status !== REFUSED) fail(answer.body);
        return { ok: false, reason: answer.body };
      },
      (): ActionOutcome => {
        fail(lost);
        return { ok: false, reason: lost };
      },
    );
  const post = (path: string, body: unknown) => void send(path, body);
  /** Asks, resolving with the id of the ask it started. */
  const ask = (request: unknown) =>
    send(API.ask, request, (answer) => {
      const started = readAnswer(answer, (body) => startedAskSchema.parse(body));
      if ("unreadable" in started) {
        fail(started.unreadable);
        return { ok: false, reason: started.unreadable };
      }
      return { ok: true, askId: started.id };
    });
  /** Asks what a pull request for a variant would push, and where; a refusal comes back with why, said nowhere else. */
  const planPullRequest = (variant: string): Promise<PlanOutcome> =>
    postSafely(API.planPullRequest, { variant }).then(
      (answer): PlanOutcome => {
        if (!isOk(answer)) return { ok: false, reason: answer.body };
        const plan = readAnswer(answer, (body) => pullRequestPlanSchema.parse(body));
        return "unreadable" in plan ? { ok: false, reason: plan.unreadable } : { ok: true, plan };
      },
      (): PlanOutcome => ({ ok: false, reason: lost }),
    );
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
      if (!transport.isInUse()) continue;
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
    rebuildApp: () => post(API.rebuildApp, {}),
    fixDesign: (variant) => send(API.fixDesign, { variant }),
    stop: (askId) => send(API.stop, { ask: askId }),
    startQueue: (askId) => send(API.startQueue, { ask: askId }),
    unqueue: (askId) => send(API.unqueue, { ask: askId }),
    dismissEmptyAsk: (askId) => post(API.dismissEmptyAsk, { ask: askId }),
    rename: (screen, variant, name) => send(API.rename, { screen, variant, name }),
    star: (screen, variant, starred) => send(API.star, { screen, variant, starred }),
    archive: (screen, rounds, archived) => send(API.archive, { screen, rounds, archived }),
    fix: (aspect, isFixed) => post(API.fixed, { aspect, fixed: isFixed }),
  };
  // Only while that screen is still open: after another opens, its phone is the newer window's to say.
  const sayAgain = () => {
    toSay = onPhone?.screen === current.screen ? onPhone : undefined;
    void reportShownDesign();
  };
  return { source, publish, fail, sayAgain };
}
