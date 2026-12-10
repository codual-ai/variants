import { describe, expect, it } from "vitest";
import { tempRepo } from "../../../packages/runner/tests/helpers/repo.js";
import { carriedSwift } from "../src/server/swift-sources.js";

const SCREEN = "App/Views/AccountScreen.swift";
const ACCOUNT = `import SwiftUI
import CloudAuth

struct AccountScreen: View {
    var session: Session
    // Ledger is only named in a comment.
    var body: some View {
        Button("Passkey") { session.signIn(with: .passkey); Haptics.select(); _ = Auth.current() }
    }
}
`;

async function carried(files: Record<string, string>, drafted = new Map<string, string | null>()) {
  const { repo, baseCommit } = await tempRepo({ [SCREEN]: ACCOUNT, ...files });
  return carriedSwift({ repo, commit: baseCommit, files: { [SCREEN]: ACCOUNT }, drafted });
}

describe("the Swift files a preview carries", () => {
  it("are the app's files declaring or extending the types the screen uses, followed through theirs", async () => {
    const files = {
      "App/Model/Session.swift": "@Observable final class Session {\n    var account: Account?\n}\n",
      "App/Model/Session+SignIn.swift":
        "extension Session {\n    func signIn(with method: SignInMethod) {}\n}\n",
      "App/Model/Account.swift": "struct Account {}\nenum SignInMethod { case passkey }\n",
      "App/Views/Haptics.swift": "@MainActor\nenum Haptics {\n    static func select() {}\n}\n",
      "App/Ledger.swift": "struct Ledger {}\n",
      "App/RummyApp.swift": "@main\nstruct RummyApp: App {}\nextension Session {}\n",
      "AppTests/SessionTests.swift": "extension Session {}\n",
      "Pods/Kit/Session.swift": "class Session {}\n",
    };
    expect(Object.keys(await carried(files)).sort()).toEqual([
      "App/Model/Account.swift",
      "App/Model/Session+SignIn.swift",
      "App/Model/Session.swift",
      "App/Views/Haptics.swift",
    ]);
  });

  it("leave a type no app file declares to be stubbed, as one from another module is", async () => {
    expect(await carried({ "App/Model/Other.swift": "struct Other {}\n" })).toEqual({});
  });

  it("read the drafted version of a file, and a type a drafted file declares", async () => {
    const drafted = new Map([
      ["App/Model/Session.swift", "final class Session { var haptics: Haptics }\n"],
      ["App/Views/Haptics.swift", "enum Haptics {}\n"],
    ]);
    expect(await carried({ "App/Model/Session.swift": "final class Session {}\n" }, drafted)).toEqual(
      Object.fromEntries(drafted),
    );
  });

  it("follow types only so deep, and carry only so many files", async () => {
    const chain = Object.fromEntries(
      [1, 2, 3, 4, 5, 6].map((n) => [`App/T${n}.swift`, `struct T${n} { var next: T${n + 1} }\n`]),
    );
    const deep = await carried({ ...chain, "App/Model/Session.swift": "class Session { var next: T1 }\n" });
    expect(Object.keys(deep).sort()).toEqual([
      "App/Model/Session.swift",
      "App/T1.swift",
      "App/T2.swift",
      "App/T3.swift",
    ]);

    const many = Object.fromEntries(
      Array.from({ length: 50 }, (_, n) => [`App/Session${n}.swift`, `extension Session {}\n`]),
    );
    const capped = await carried({ ...many, "App/Model/Session.swift": "class Session {}\n" });
    expect(Object.keys(capped)).toHaveLength(40);
  });

  it("skip extensions of types the app doesn't declare, and take one file declaring each type", async () => {
    const files = {
      "App/Model/Session.swift": "final class Session {}\n",
      "App/Old/Session.swift": "final class Session {}\n",
      "App/Views/View+Card.swift": "extension View { func card() -> some View { self } }\n",
      "App/Views/Haptics.swift": "enum Haptics {}\nstruct Session {}\n",
    };
    expect(Object.keys(await carried(files))).toEqual(["App/Model/Session.swift"]);
  });

  it("take a top-level declaration over one nested in another type", async () => {
    const files = {
      "App/Account/Settings.swift": "struct Settings {\n    final class Session {}\n}\n",
      "App/Model/Session.swift": "final class Session {}\n",
    };
    expect(Object.keys(await carried(files))).toEqual(["App/Model/Session.swift"]);
  });

  it("ignore declarations in comments and strings", async () => {
    const files = {
      "App/Notes.swift": '// struct Session lives here\nlet note = "enum Haptics"\n',
      "App/Model/Session.swift": "final class Session {}\n",
    };
    expect(Object.keys(await carried(files))).toEqual(["App/Model/Session.swift"]);
  });

  it("fail when git can't read the commit, rather than stub every type", async () => {
    const { repo } = await tempRepo({ [SCREEN]: ACCOUNT });
    const read = carriedSwift({
      repo,
      commit: "f".repeat(40),
      files: { [SCREEN]: ACCOUNT },
      drafted: new Map(),
    });
    await expect(read).rejects.toThrow(/git grep failed/);
  });
});
