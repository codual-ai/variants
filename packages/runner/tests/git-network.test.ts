import { chmod, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { batchSshCommand, gitOverNetwork } from "../src/git.js";
import { gitIn, tempDir, tempRepo } from "./helpers/repo.js";

describe("git over the network", () => {
  it("keeps the person's own ssh command, and tells ssh never to ask on the terminal", () => {
    expect(batchSshCommand(undefined, "")).toBe("ssh -o BatchMode=yes");
    expect(batchSshCommand(undefined, "ssh -i ~/.ssh/work\n")).toBe("ssh -i ~/.ssh/work -o BatchMode=yes");
    expect(batchSshCommand("ssh -p 2222", "ssh -i ~/.ssh/work")).toBe("ssh -p 2222 -o BatchMode=yes");
  });

  it("runs the ssh command the repository is set to use, in batch mode", async () => {
    const { repo } = await tempRepo({ "README.md": "Sample\n" });
    const ssh = path.join(await tempDir(), "ssh");
    await writeFile(ssh, `#!/bin/sh\nprintf '%s ' "$@" > "${ssh}.args"\nexit 1\n`);
    await chmod(ssh, 0o755);
    gitIn(repo, "config", "core.sshCommand", ssh);
    await expect(
      gitOverNetwork(repo, ["ls-remote", "ssh://git@host.invalid/acme/app.git"]),
    ).rejects.toThrow();
    const args = await readFile(`${ssh}.args`, "utf8");
    expect(args).toContain("-o BatchMode=yes");
    expect(args).toContain("git@host.invalid");
  });
});
