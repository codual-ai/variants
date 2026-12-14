import type { ScreenImage } from "../types.js";
import { type PreviewStatus, previewStatus } from "../variant-state.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** The design on the phone, as a host that draws the phone itself needs it. */
export interface ShownDesign {
  readonly id: string;
  /** Its name, or the screen's for the design you started from. */
  readonly name: string;
  /** Whether it's the screen as your code has it now, which every round grows from. */
  readonly isCurrentScreen: boolean;
  /** Whether it's starred, counting a star still being saved, as its card shows it. */
  readonly isStarred: boolean;
  /** Its picture once drawn; `null` until then. */
  readonly image: ScreenImage | null;
  /** Where its preview is, as its card says. */
  readonly status: PreviewStatus;
}

/** The design on the phone; `null` before the tree has one. */
export function shownDesign({ view, snapshot, stars }: WorkspaceModel): ShownDesign | null {
  if (view === null) return null;
  const { shown, shownDetails, platform, screenName } = view;
  const isCurrentScreen = shown.parent === null;
  return {
    id: shown.id,
    name: isCurrentScreen ? screenName : (shownDetails?.name ?? shown.id),
    isCurrentScreen,
    isStarred: stars?.starred.has(shown.id) ?? snapshot.starred.includes(shown.id),
    image: shownDetails?.screens[platform]?.[0]?.image ?? null,
    status: previewStatus(shown, shownDetails, platform),
  };
}
