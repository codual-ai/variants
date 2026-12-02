/** Hides secrets in text before it is shown to people. */

// How GitHub's tokens start: personal, OAuth, user-to-server, server-to-server, refresh, and fine-grained.
const TOKEN_STARTS = ["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_"];
const TOKEN = new RegExp(`\\b(?:${TOKEN_STARTS.join("|")})\\w+`, "g");
// The name and password inside an address: the `name:password@` of `https://name:password@host`.
const SIGN_IN_IN_ADDRESS = /\/\/[^/@\s]+@/g;
const HIDDEN = "[hidden]";

/** `text` with every GitHub token, and every sign-in written inside an address, replaced by "[hidden]". */
export function withoutSecrets(text: string): string {
  return text.replace(TOKEN, HIDDEN).replace(SIGN_IN_IN_ADDRESS, `//${HIDDEN}@`);
}
