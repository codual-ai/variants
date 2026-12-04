/** Writes a pull request's title and description for a design. Text in, text out: nothing here runs a command. */

import { type CommittedPictures, SIDES, type Side } from "./design-pictures.js";
import type { GithubRepo } from "./github-address.js";

/** What the description says about a design. */
export interface DesignStory {
  /** The words of the ask that made the design. */
  asked: string;
  /** Why the design is as it is; empty when its agent didn't say. */
  why: string;
  /** The crash in the app's words, when the design crashed as its preview opened. */
  crash?: string | undefined;
}

const PICTURE_WIDTH = 300;
const NO_PICTURE = "No picture.";
const CLOSING = "Made with Codual Variants.";
const ZERO_WIDTH_SPACE = "\u200B";

/**
 * Words someone typed, safe in a pull request: with an unseen space after each `@` and `#`, they read the same, and
 * GitHub notifies nobody for `@name` and links or closes no issue for `#12`.
 */
export function unlinked(words: string): string {
  return words.replaceAll("@", `@${ZERO_WIDTH_SPACE}`).replaceAll("#", `#${ZERO_WIDTH_SPACE}`);
}

export const titleOf = (name: string) => unlinked(`Design: ${name}`);

/**
 * Where GitHub shows a picture from the design's branch, to whoever can see the project. By commit, so the picture
 * stays after the branch is merged or deleted.
 */
function pictureUrl(github: GithubRepo, commit: string, file: string): string {
  return `https://${github.host}/${github.name}/blob/${commit}/${encodeURI(file)}?raw=true`;
}

/** One cell of the pictures table: the picture, or words when there is none, never a broken image. */
function pictureCell(github: GithubRepo, pictures: CommittedPictures, side: Side): string {
  const file = pictures[side];
  if (file === undefined) return NO_PICTURE;
  const url = pictureUrl(github, pictures.commit, file);
  return `<img src="${url}" width="${PICTURE_WIDTH}" alt="The screen ${side}">`;
}

const quoted = (words: string) =>
  words
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

/**
 * The description: what was asked, why when the agent said, the screen before and after, why the pictures were left
 * out when they were, and one closing line.
 */
export function bodyOf(story: DesignStory, github: GithubRepo, pictures: CommittedPictures): string {
  const [before, after] = SIDES.map((side) => pictureCell(github, pictures, side));
  const sections = [
    `**Asked**\n\n${quoted(unlinked(story.asked))}`,
    story.why === "" ? undefined : `**Why**\n\n${unlinked(story.why)}`,
    story.crash === undefined
      ? undefined
      : `This design crashed when it opened in the preview: ${unlinked(story.crash)}`,
    `| Before | After |\n| --- | --- |\n| ${before} | ${after} |`,
    pictures.skipped,
    CLOSING,
  ];
  return sections.filter((section) => section !== undefined).join("\n\n");
}
