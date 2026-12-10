import {
  type NetworkCapture,
  type NetworkEntry,
  type NetworkReading,
  startNetworkCapture,
} from "@codual/replay/crash";

/** The requests a launched app makes, recorded by Replay's library from its launch until `stop`. */
export interface AppNetwork {
  /** The variables to launch the app with, so it records its requests; none when recording couldn't start. */
  readonly environment: Readonly<Record<string, string>>;
  /**
   * Ends recording, once the app has quit or is about to be launched again, and gives its requests, oldest first,
   * without Codual's own. Every call gives the same requests; none when they couldn't be read, or when the recording
   * filled up, so its last requests are missing and the ones there would mislead.
   */
  stop(): Promise<NetworkEntry[]>;
}

export interface AppNetworkOptions {
  /** Where Codual itself answers the app, as `http://127.0.0.1:<port>`; its requests are left out. */
  codualOrigin: string;
  signal?: AbortSignal;
  startCapture?: (signal?: AbortSignal) => Promise<NetworkCapture>;
}

const NOT_RECORDING: AppNetwork = { environment: {}, stop: async () => [] };

/** Replay's iOS library records at most this many requests a launch, then no more. */
const MOST_RECORDED = 2_001;

/**
 * Starts recording the requests of the app about to be launched. A preview never waits on them: when recording
 * can't start, such as on an iOS Replay can't watch, the app launches without it and a crash has no requests.
 */
export async function startAppNetwork({
  codualOrigin,
  signal,
  startCapture = startNetworkCapture,
}: AppNetworkOptions): Promise<AppNetwork> {
  const capture = await startCapture(signal).catch(() => {
    signal?.throwIfAborted();
    return undefined;
  });
  if (capture === undefined) return NOT_RECORDING;
  let requests: Promise<NetworkEntry[]> | undefined;
  return {
    environment: capture.environment,
    stop: () => {
      requests ??= appRequests(capture, codualOrigin);
      return requests;
    },
  };
}

async function appRequests(capture: NetworkCapture, codualOrigin: string): Promise<NetworkEntry[]> {
  const reading = await capture.stop().catch(() => undefined);
  if (reading?.kind !== "recorded" || recordedCount(reading) >= MOST_RECORDED) return [];
  return reading.entries.filter((entry) => URL.parse(entry.url)?.origin !== codualOrigin);
}

/**
 * How many requests the recording holds, those it couldn't read included: Replay counts them only in a note, as
 * "<count> recorded requests couldn't be read."
 */
function recordedCount(reading: Extract<NetworkReading, { kind: "recorded" }>): number {
  const unreadable = reading.notes.map((note) => Number.parseInt(note, 10)).filter(Number.isSafeInteger);
  return reading.entries.length + unreadable.reduce((sum, count) => sum + count, 0);
}

/** The recording of one app's requests at a time, for a host that launches the app again and again. */
export interface AppRecordings {
  /** Ends the recording before, then starts one for the app about to be launched. */
  start(): Promise<AppNetwork>;
  /** Ends the recording under way, if any, and cleans it up. */
  stop(): Promise<void>;
}

/** Recordings that stop for good once `signal` aborts: one starting then is stopped at once, and the start throws. */
export function createAppRecordings(options: AppNetworkOptions): AppRecordings {
  let current: AppNetwork | undefined;
  const stop = async () => {
    const stopping = current;
    current = undefined;
    await stopping?.stop();
  };
  return {
    async start() {
      await stop();
      const network = await startAppNetwork(options);
      current = network;
      // The host may have stopped, and cleaned up, while this recording started.
      if (options.signal?.aborted) {
        await stop();
        options.signal.throwIfAborted();
      }
      return network;
    },
    stop,
  };
}
