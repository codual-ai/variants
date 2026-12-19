import { afterEach, describe, expect, it, vi } from "vitest";
import { AppChanges } from "../src/server/app-changes.js";

/** Waits that check at once, over files whose revision the test sets. */
function watching(first = "broken") {
  const files = { revision: vi.fn(async () => first) };
  const onChange = vi.fn();
  const changes = new AppChanges({ revision: () => files.revision(), onChange, checkEveryMs: 1 });
  opened.push(changes);
  return { files, onChange, changes };
}

const opened: AppChanges[] = [];
afterEach(() => {
  for (const changes of opened.splice(0)) changes.stop();
});

describe("waiting for the app to change", () => {
  it("says once when a file changes, even after the files couldn't be read", async () => {
    const { files, onChange, changes } = watching();
    files.revision.mockRejectedValueOnce(new Error("index.lock exists"));
    changes.waitFrom("broken");
    await vi.waitFor(() => expect(files.revision.mock.calls.length).toBeGreaterThan(2));
    expect(onChange).not.toHaveBeenCalled();
    files.revision.mockResolvedValue("fixed");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled());
    const checks = files.revision.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(files.revision).toHaveBeenCalledTimes(checks);
  });

  it("says nothing once stopped, even in the middle of a check", async () => {
    const { files, onChange, changes } = watching();
    let finishCheck = (_revision: string) => {};
    files.revision.mockImplementation(() => new Promise((resolve) => (finishCheck = resolve)));
    changes.waitFrom("broken");
    await vi.waitFor(() => expect(files.revision).toHaveBeenCalled());
    changes.stop();
    finishCheck("fixed");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChange).not.toHaveBeenCalled();
    expect(files.revision).toHaveBeenCalledTimes(1);
  });
});
