/** Words only screen readers get in a narrow panel, where an icon or a nearby name says enough. */
export const HIDDEN_WHEN_NARROW = "@max-[400px]/panel:sr-only";
/** What stands in for those words, only there. */
export const SHOWN_WHEN_NARROW = "hidden @max-[400px]/panel:block";
/** Words only screen readers get, in the narrowest panels alone. */
export const HIDDEN_WHEN_NARROWEST = "@max-[320px]/panel:sr-only";
