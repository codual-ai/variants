import type { ActionOutcome } from "../../src/types.js";

/** An action Codual answers only when the test says, with `answer`. */
export function answerLater() {
  let answer = (_outcome: ActionOutcome) => {};
  const answered = new Promise<ActionOutcome>((resolve) => {
    answer = resolve;
  });
  return { answered, answer };
}
