/**
 * Marks a layer the workspace draws outside itself (a popover, a menu, a dialog), so its key presses count as the
 * workspace's: spread onto the layer's content.
 */
export const WORKSPACE_LAYER = { "data-variants-layer": "" } as const;

export const WORKSPACE_LAYER_SELECTOR = "[data-variants-layer]";
