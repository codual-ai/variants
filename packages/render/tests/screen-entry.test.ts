import { describe, expect, it } from "vitest";
import { explainCompileError, hostedEntry, viewName } from "../src/swiftui/screen-entry.js";
import { codeOnly, previewBody, previewOf } from "../src/swiftui/swift-preview.js";
import { buildFailure } from "../src/swiftui/xcodebuild.js";

const ACCOUNT = `import SwiftUI

struct Session {}

struct AccountScreen: View {
    var session: Session
    var body: some View { Text("Account") }
}
`;

describe("previews", () => {
  it("build the view with the body of the file's first #Preview", () => {
    const source = `${ACCOUNT}#Preview {\n    let session = Session()\n    AccountScreen(session: session)\n}\n#Preview { EmptyView() }\n`;
    expect(previewBody(source, "AccountScreen")).toBe(
      "\n    let session = Session()\n    AccountScreen(session: session)\n",
    );
  });

  it("prefer the #Preview named after the view", () => {
    const source = `${ACCOUNT}#Preview("Empty", traits: .sizeThatFitsLayout) { EmptyView() }\n#Preview("AccountScreen") { AccountScreen(session: Session()) }\n`;
    expect(previewBody(source, "AccountScreen")).toBe(" AccountScreen(session: Session()) ");
  });

  it("read a PreviewProvider's previews through the provider, so its other members resolve", () => {
    const source = `${ACCOUNT}struct AccountScreen_Previews: PreviewProvider {\n    static let session = Session()\n    static var previews: some View { AccountScreen(session: session) }\n}\n`;
    expect(previewBody(source, "AccountScreen")).toBe(" AccountScreen_Previews.previews ");
  });

  it("skip braces and #Preview in strings and comments", () => {
    const source = `${ACCOUNT}// #Preview { Broken() }
/* #Preview { /* nested } */ Broken() } */
#Preview {
    Text("} #Preview {") // }
    Text("""
    }
    """)
}
`;
    expect(previewBody(source, "AccountScreen")).toBe(
      '\n    Text("} #Preview {") // }\n    Text("""\n    }\n    """)\n',
    );
  });

  it("skip raw strings, interpolations with quotes in them, and read one under #if DEBUG", () => {
    expect(previewBody(`${ACCOUNT}#Preview { Text(#"a " } " b"#) }\n`, "AccountScreen")).toBe(
      ' Text(#"a " } " b"#) ',
    );
    const interpolated = `${ACCOUNT}#if DEBUG\n#Preview { Text("\\(session.name ?? "}") x") }\n#endif\n`;
    expect(previewBody(interpolated, "AccountScreen")).toBe(' Text("\\(session.name ?? "}") x") ');
    expect(codeOnly('a("\\(b("c")) d") // e\n')).toBe("a(   b(   )    )     \n");
  });

  it("lift @Previewable state into the host, and can't use a UIKit preview", () => {
    const stateful = `${ACCOUNT}#Preview {\n    @Previewable @State var count = 0\n    AccountScreen(session: Session())\n}\n`;
    expect(previewOf(stateful, "AccountScreen")).toEqual({
      state: ["@State var count = 0"],
      body: "\n    AccountScreen(session: Session())\n",
    });
    const spread = `${ACCOUNT}#Preview {\n    @Previewable @State var items = [\n        1,\n    ]\n    EmptyView()\n}\n`;
    expect(previewOf(spread, "AccountScreen")).toEqual({
      unusable: "each @Previewable has to be one declaration on its own line",
    });
    const uikit = `${ACCOUNT}#Preview { UIHostingController(rootView: AccountScreen(session: Session())) }\n`;
    expect(previewOf(uikit, "AccountScreen")).toEqual({
      unusable: "it shows a UIKit view, which Codual can't draw yet",
    });
    expect(previewOf(ACCOUNT, "AccountScreen")).toBeUndefined();
  });

  it("render a host built from the preview, in a copy of the entry file, or else the view itself", () => {
    const withPreview = `${ACCOUNT}#Preview { AccountScreen(session: Session()) }\n`;
    expect(hostedEntry(withPreview, "AccountScreen")).toEqual({
      source: `${withPreview}\n\nstruct VariantsPreviewHost: View {\n    var body: some View { AccountScreen(session: Session()) }\n}\n`,
      view: "VariantsPreviewHost",
    });
    expect(hostedEntry(ACCOUNT, "AccountScreen")).toEqual({ source: ACCOUNT, view: "AccountScreen" });
  });
});

describe("a screen's view", () => {
  it("is the one named after the entry file unless a component is given", () => {
    expect(viewName("Screens/Paywall.swift", "default")).toBe("Paywall");
    expect(viewName("Screens/Paywall.swift", "PaywallScreen")).toBe("PaywallScreen");
    expect(() => viewName("Screens/paywall-v2.swift", "default")).toThrow(/not a Swift type name/);
  });

  it("asks for a #Preview when it needs arguments, and says why one can't be used", () => {
    const line = "VariantsEntry.swift:5:70: missing argument for parameter 'session' in call";
    expect(explainCompileError(line, "AccountScreen", ACCOUNT)).toMatch(
      /^Codual couldn't build AccountScreen without/,
    );
    expect(explainCompileError(line, "AccountScreen", `${ACCOUNT}#Preview { UIViewController() }\n`)).toBe(
      "Codual couldn't use AccountScreen's #Preview; it shows a UIKit view, which Codual can't draw yet.",
    );
    expect(explainCompileError("Home.swift:1:1: oops", "AccountScreen", ACCOUNT)).toBe(
      "Home.swift:1:1: oops",
    );
  });
});

describe("a build's failure", () => {
  it("is the errors it named, each once, or else the end of what it printed", () => {
    const error = "/app/Home.swift:3:1: error: broken";
    expect(buildFailure([error, "note: x", error, "xcodebuild: error: no scheme"].join("\n"))).toBe(
      `${error}\nno scheme`,
    );
    expect(buildFailure("Signing needs a team.\n")).toBe("Signing needs a team.");
  });
});
