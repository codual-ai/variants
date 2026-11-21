import { useEffect, useState } from "react";
import { type Theme, VarianceWorkspace } from "../src/index.js";
import { createAcmeSource } from "./acme/source.js";

const START =
  new URLSearchParams(window.location.search).get("start") === "explored" ? "explored" : "first-run";
const SOURCE = createAcmeSource(START);

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Acme Habits' paywall in the Variance workspace, fed by a stand-in source. Add `?start=explored` for two rounds in. */
export function DemoApp() {
  const [theme, setTheme] = useState<Theme>(systemTheme);
  // The theme lives on the page root, so popovers rendered at the end of body get it too.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return (
    <div className="h-dvh font-sans antialiased">
      {/* The page's one heading; the workspace's own landmarks hold everything else. */}
      <aside aria-label="About this demo" className="sr-only">
        <h1>Variance demo: Acme Habits</h1>
      </aside>
      <VarianceWorkspace source={SOURCE} theme={theme} onThemeChange={setTheme} />
    </div>
  );
}
