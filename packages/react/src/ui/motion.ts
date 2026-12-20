/** Whether things may move: not where the user asks for less motion, nor where nothing can say. */
export const canMove = () => window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches === true;
