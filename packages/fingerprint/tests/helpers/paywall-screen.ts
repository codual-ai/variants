import type { Part, Use } from "./paywall.js";

/** Child indexes of the paywall's top-level regions. */
export const REGION = { header: 0, plans: 1, features: 2, actions: 3, footer: 4 } as const;

export const plan = (name: string, price: string): Part => ({
  kind: "stack-h",
  uses: ["surface", "corner", "gap"],
  children: [
    { kind: "text", text: name, uses: ["ink", "label"] },
    { kind: "text", text: price, uses: ["muted", "body"] },
  ],
});

const feature = (text: string): Part => ({ kind: "text", text, uses: ["ink", "body"] });

const button = (text: string, action: string, uses: readonly Use[] = ["brand", "label", "corner"]): Part => ({
  kind: "button",
  text,
  action,
  uses,
});

/** The paywall as the app has it: a header, two plans, a feature list, the buy buttons and a legal footer. */
export function paywall(): Part {
  return {
    kind: "scroll",
    uses: ["surface", "padding", "family"],
    children: [
      {
        kind: "stack-v",
        uses: ["gap"],
        children: [
          { kind: "image" },
          { kind: "text", text: "Unlock Pro", uses: ["ink", "title"] },
          { kind: "text", text: "Everything you need to ship faster", uses: ["muted", "body"] },
        ],
      },
      { kind: "stack-v", uses: ["gap"], children: [plan("Yearly", "$59.99"), plan("Monthly", "$7.99")] },
      {
        kind: "list",
        children: [feature("Unlimited projects"), feature("Offline mode"), feature("Priority support")],
      },
      {
        kind: "stack-v",
        uses: ["gap"],
        children: [
          button("Start free trial", "checkout"),
          button("Restore purchases", "restore", ["muted", "body"]),
        ],
      },
      {
        kind: "stack-h",
        children: [button("Terms", "terms", ["muted"]), button("Privacy", "privacy", ["muted"])],
      },
    ],
  };
}
