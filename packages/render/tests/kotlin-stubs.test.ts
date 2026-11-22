import { describe, expect, it } from "vitest";
import { codeOnly, readKotlin } from "../src/compose/kotlin-source.js";
import { mergeResources, planKotlinStubs, resourceFiles } from "../src/compose/stubs.js";

describe("readKotlin", () => {
  it("reads the package and imports, with aliases, stars and quoted names", () => {
    const file = readKotlin(
      "package com.example.`in`.ui\n\nimport androidx.compose.runtime.Composable\nimport com.example.R as AppR\nimport com.example.model.*\n",
    );
    expect(file.packageName).toBe("com.example.in.ui");
    expect(file.imports).toEqual([
      { path: "androidx.compose.runtime.Composable", local: "Composable", star: false },
      { path: "com.example.R", local: "AppR", star: false },
      { path: "com.example.model", local: "model", star: true },
    ]);
  });

  it("ignores comments, nested comments and strings", () => {
    const source =
      '/* a /* nested */ import x.Y */\n// import z.W\nval s = "R.string.no"\nval t = """\nimport q.Q\n"""\n';
    const code = codeOnly(source);
    expect(readKotlin(code).imports).toEqual([]);
    expect(code).not.toContain("R.string");
    expect(code).toHaveLength(source.length);
  });

  it("keeps the code inside string templates", () => {
    const code = codeOnly(`val a = "Hi \${stringResource(R.string.name, "x")} and $b"\nval c = 1\n`);
    expect(code).toContain("stringResource(R.string.name");
    expect(code).toContain("val c = 1");
    expect(code).not.toContain("Hi");
  });
});

const screen = (body: string, imports = "") =>
  `package com.example.ui\n\nimport androidx.compose.runtime.Composable\n${imports}\n@Composable\nfun Screen() {\n${body}\n}\n`;

describe("planKotlinStubs", () => {
  it("plans placeholder resources for each R class, imported, renamed or in the file's own package", () => {
    const plan = planKotlinStubs([
      [
        "ui/Screen.kt",
        screen(
          "Text(stringResource(DsR.string.title)); Icon(painterResource(R.drawable.ic_close))",
          "import com.example.design.R as DsR",
        ),
      ],
      ["ui/Card.kt", screen("Text(pluralStringResource(R.plurals.days, 2))")],
    ]);
    expect(plan.resources).toEqual(
      new Map([
        ["com.example.design", new Map([["string", new Set(["title"])]])],
        [
          "com.example.ui",
          new Map([
            ["drawable", new Set(["ic_close"])],
            ["plurals", new Set(["days"])],
          ]),
        ],
      ]),
    );
    expect(plan.files.size).toBe(0);
  });

  it("stubs a missing type the screen only names as a type with an empty interface", () => {
    const plan = planKotlinStubs([
      [
        "ui/Screen.kt",
        screen("", "import com.example.billing.Subscription").replace(
          "Screen()",
          "Screen(subscription: Subscription? = null)",
        ),
      ],
    ]);
    expect(plan.files).toEqual(
      new Map([
        [
          "com/example/billing/Subscription.kt",
          expect.stringMatching(/^package com\.example\.billing\n[\s\S]*interface Subscription\n$/),
        ],
      ]),
    );
  });

  it("doesn't take android.R for the file's own R, or a parent package for a missing one", () => {
    const plan = planKotlinStubs([
      [
        "ui/Screen.kt",
        screen(
          "Icon(android.R.drawable.ic_menu_close_clear_cancel); R.attr.x",
          "import android.R\nimport com.example.model.User",
        )
          .replace("package com.example.ui", "package com.example")
          .replace("Screen()", "Screen(user: User? = null)"),
      ],
    ]);
    expect(plan.resources.size).toBe(0);
    expect([...plan.files.keys()]).toEqual(["com/example/model/User.kt"]);
  });

  it("leaves imports of the job's own packages and the harness's libraries alone", () => {
    const plan = planKotlinStubs([
      [
        "ui/Screen.kt",
        screen("Card()", "import com.example.design.Card\nimport androidx.compose.material3.Text"),
      ],
      ["design/Card.kt", "package com.example.design\n\nfun Card() {}\n"],
    ]);
    expect(plan).toEqual({ files: new Map(), resources: new Map() });
  });

  it("reports every missing import it can't stub, and resources it can't fake", () => {
    expect(() =>
      planKotlinStubs([
        [
          "ui/Screen.kt",
          screen(
            "track(); Logo(); R.font.inter",
            "import com.example.analytics.track\nimport com.example.design.Logo\nimport coil.compose.*",
          ),
        ],
      ]),
    ).toThrow(
      /ui\/Screen\.kt imports com\.example\.analytics\.track, [\s\S]*com\.example\.design\.Logo[\s\S]*coil\.compose\.\*[\s\S]*R\.font\.inter/,
    );
  });
});

describe("resourceFiles", () => {
  it("writes readable placeholder strings, gray colors and transparent images", () => {
    const merged = mergeResources([
      new Map([["com.example", new Map([["string", new Set(["restore_purchases"])]])]]),
      new Map([
        [
          "com.example",
          new Map([
            ["color", new Set(["brand"])],
            ["mipmap", new Set(["logo"])],
          ]),
        ],
      ]),
    ]);
    const files = resourceFiles(merged.get("com.example") ?? new Map());
    expect([...files.keys()]).toEqual(["values/placeholders.xml", "mipmap/logo.xml"]);
    expect(files.get("values/placeholders.xml")).toContain(
      '<string name="restore_purchases">Restore purchases</string>',
    );
    expect(files.get("values/placeholders.xml")).toContain('<color name="brand">#FF9E9E9E</color>');
    expect(files.get("mipmap/logo.xml")).toContain('android:fillColor="#00000000"');
  });
});
