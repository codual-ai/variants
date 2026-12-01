import { screen, within } from "@testing-library/react";

const askForm = () => within(screen.getByRole("form", { name: "Ask for variants" }));

/** What the ask box says it changes: "Changes: Whole screen". */
export const scopeChip = (): HTMLElement => askForm().getByText("Changes:").parentElement!;

/** What the ask box says it locks: "3 locked". */
export const lockChip = () => askForm().getByRole("button", { name: /locked/ });
