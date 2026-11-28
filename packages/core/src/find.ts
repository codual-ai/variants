import { z } from "zod";
import { webUrlSchema } from "./reference.js";

/** A search for inspiration shows at most this many finds. */
export const MAX_FINDS = 12;

/** A real-world example the user's coding agent found on the web, to borrow style from. */
export const findSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: webUrlSchema,
  // A missing or odd picture still leaves a find worth showing, as a title card.
  imageUrl: webUrlSchema.optional().catch(undefined),
  /** One line on what's worth borrowing. */
  why: z.string().trim().min(1).max(300),
});

export const findsSchema = z.array(findSchema).max(MAX_FINDS);

export type Find = z.infer<typeof findSchema>;
