import { expect, it } from "vitest";
import { PreviewLine } from "../src/server/preview-line.js";

it("keeps a preview lined up last behind every preview added at the back later", async () => {
  const line = new PreviewLine(
    () => () => {},
    () => {},
  );
  const drawn: string[] = [];
  const draw = (key: string) => async () => void drawn.push(key);
  line.add("drawing", draw("drawing"));
  const retried = line.add("retry", draw("retry"), "last");
  line.add("new", draw("new"));
  line.add("current", draw("current"), "front");
  expect(["current", "new", "retry"].map((key) => line.position(key))).toEqual([1, 2, 3]);
  await retried;
  expect(drawn).toEqual(["drawing", "current", "new", "retry"]);
});
