import { Component, Profiler, useRef } from "react";
import { LogBox, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Screen } from "./generated/entry";
import { RENDER_ID, SIGNAL_URL } from "./generated/signal";

// Warnings and error toasts would show up in the screenshots; errors are reported to the host instead.
LogBox.ignoreAllLogs(true);

let shownRenderId = RENDER_ID;

// A failed report can't be reported, so the host's deadline covers it.
const report = (message) =>
  fetch(SIGNAL_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(message),
  }).catch(() => {});

const describe = (error) => (error instanceof Error ? error.message : String(error));

// LogBox would cover the screen. Fast Refresh hands it Metro's compile errors as Error objects, which go to
// the host; runtime errors arrive as plain data and are reported by the boundary and the handler below.
LogBox.addException = (error) => {
  if (error instanceof Error)
    report({ renderId: shownRenderId, status: "compile-error", message: error.message });
};

// Uncaught errors land here. Replacing the handler also keeps the red error screen out of screenshots.
globalThis.ErrorUtils?.setGlobalHandler((error) => {
  report({ renderId: shownRenderId, status: "error", message: describe(error) });
});

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    report({ renderId: this.props.renderId, status: "error", message: describe(error) });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Reports "rendered" once a frame has been drawn after React's last commit for this render. */
function useRenderedSignal(renderId) {
  const frame = useRef(0);
  return () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => report({ renderId, status: "rendered" }));
    });
  };
}

export function App() {
  shownRenderId = RENDER_ID;
  const onRender = useRenderedSignal(RENDER_ID);
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1 }}>
        <Boundary key={RENDER_ID} renderId={RENDER_ID}>
          <Profiler id="screen" onRender={onRender}>
            <Screen />
          </Profiler>
        </Boundary>
      </View>
    </SafeAreaProvider>
  );
}
