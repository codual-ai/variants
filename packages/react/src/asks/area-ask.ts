import { MAX_REFERENCES, type Platform, type Reference, type Selection } from "@codual/variants-core/browser";
import { cropPicture } from "../stage/crop-picture.js";
import type { PreviewScreen, Rect, Region, VariantDetails } from "../types.js";

/** The id of the area dragged out on the screen with the Selector, kept among the screen's parts. */
export const DRAWN_AREA = "drawn-area";

/** The variant's details with an area dragged out on its first screen added to that screen's parts. */
export function withDrawnArea(
  details: VariantDetails | undefined,
  platform: Platform,
  frame: Rect | null,
): VariantDetails | undefined {
  const [first, ...rest] = details?.screens[platform] ?? [];
  if (details === undefined || first === undefined || frame === null) return details;
  const drawn: Region = { id: DRAWN_AREA, label: null, rect: frame, inCode: false };
  const screen = { ...first, regions: [...first.regions, drawn] };
  return { ...details, screens: { ...details.screens, [platform]: [screen, ...rest] } };
}

/** A part selected where it is on the preview: its region, where it is, and the picture it's cut from. */
export interface SelectedArea {
  readonly region: Region;
  readonly rect: Rect;
  readonly src: string;
}

interface AreaAskable {
  readonly text: string;
  readonly selection: Selection;
  readonly references?: readonly Reference[];
}

const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

/** The selected part, when it's placed on the screen's preview; `undefined` for anything else. */
export function selectedAreaOf(
  selection: Selection,
  screen: PreviewScreen | undefined,
): SelectedArea | undefined {
  if (selection.kind !== "part" || screen?.image == null) return undefined;
  const region = screen.regions.find((each) => each.id === selection.part);
  if (region?.rect == null) return undefined;
  return { region, rect: region.rect, src: screen.image.src };
}

/**
 * An ask about an area that isn't one of the code's parts, as an ask about `whole` that says which area may change
 * and adds its picture, when there's room for it and it can be cut.
 */
export async function describeArea<T extends AreaAskable>(
  ask: T,
  area: SelectedArea,
  whole: Selection,
): Promise<T> {
  const references = ask.references ?? [];
  const picture =
    references.length < MAX_REFERENCES ? await cropPicture(area.src, area.rect).catch(() => null) : null;
  return {
    ...ask,
    selection: whole,
    text: areaAskText(ask.text, area.rect, picture !== null),
    references: picture === null ? references : [...references, picture],
  };
}

/** What an ask about an area adds for the agent, as `areaAskText` writes it. */
const AREA_NOTE =
  /\n\nChange only what's in this area of the screen: \d+% from the left and \d+% from the top, \d+% wide and \d+% tall\.(?: The last reference picture shows it\.)? Leave everything else as it is\./g;

/** An ask's words as they were typed, without what an area adds for the agent. */
export const withoutAreaNote = (text: string) => text.replace(AREA_NOTE, "");

/**
 * The ask's text with the area it may change, in words an agent can find on the screenshot, in place of the area an
 * edited ask was about.
 */
function areaAskText(text: string, rect: Rect, hasPicture: boolean): string {
  const where = `${percent(rect.x)} from the left and ${percent(rect.y)} from the top, ${percent(rect.width)} wide and ${percent(rect.height)} tall`;
  const picture = hasPicture ? " The last reference picture shows it." : "";
  return `${withoutAreaNote(text)}\n\nChange only what's in this area of the screen: ${where}.${picture} Leave everything else as it is.`;
}
