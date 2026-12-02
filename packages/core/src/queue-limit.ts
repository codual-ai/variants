/** How many asks can wait in a screen's queue at once. */
export const MAX_QUEUED = 5;

/** What a send past it is refused with. */
export const QUEUE_FULL = `Up to ${MAX_QUEUED} asks can wait at once. Wait for one to start, or remove one.`;
