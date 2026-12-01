/** How many variants an explore makes: at least, and at most. A refine makes 1. */
export const MIN_EXPLORE = 2;
export const MAX_EXPLORE = 5;

/** What every refusal of another count says. */
export const EXPLORE_COUNT_RULE = `Explore makes ${MIN_EXPLORE} to ${MAX_EXPLORE} variants.`;
