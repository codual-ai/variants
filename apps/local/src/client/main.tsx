import "./styles.css";
import { type Theme, type VariantsSource, VariantsWorkspace } from "@codual/variants-react";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { connectSource } from "./local-source.js";

const systemTheme = (): Theme =>
  window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

function App({ source }: { readonly source: VariantsSource }) {
  const [theme, setTheme] = useState<Theme>(systemTheme);
  // On the page root, so menus rendered at the end of body get the theme too.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return (
    <main className="h-dvh font-sans antialiased">
      <h1 className="sr-only">Codual Variants</h1>
      <VariantsWorkspace source={source} theme={theme} onThemeChange={setTheme} />
    </main>
  );
}

const element = document.getElementById("root");
if (element === null) throw new Error("The page has no #root element.");
const root = createRoot(element);
connectSource().then(
  (source) =>
    root.render(
      <StrictMode>
        <App source={source} />
      </StrictMode>,
    ),
  (error: unknown) =>
    root.render(<p className="p-6 text-sm">{error instanceof Error ? error.message : String(error)}</p>),
);
