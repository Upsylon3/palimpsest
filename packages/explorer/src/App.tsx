import type { World, WorldSettingsInput } from "@palimpsest/core";
import { useEffect, useState } from "react";
import type { AtlasScene } from "./map/atlas/scene.js";
import type { OverlayScene } from "./map/overlay/overlay-scene.js";
import type { WorldIndex } from "./worker/index-build.js";
import { GenerationScreen } from "./ui/GenerationScreen.js";
import { MapScreen } from "./ui/MapScreen.js";
import { StartScreen } from "./ui/StartScreen.js";
import { decodeView, settingsOf, showInAddress, type SharedView } from "./ui/share.js";
import "./styles/app.css";

type Screen =
  | { name: "start" }
  | { name: "generating"; input: WorldSettingsInput; shared?: SharedView }
  | {
      name: "ready";
      world: World;
      scene: AtlasScene;
      overlay: OverlayScene;
      index: WorldIndex;
      shared?: SharedView;
    };

/** A shared link in the address skips the start screen: its world is made at once. */
function screenOfAddress(): Screen {
  const shared = decodeView(window.location.hash);
  return shared === null
    ? { name: "start" }
    : { name: "generating", input: settingsOf(shared), shared };
}

export function App() {
  const [screen, setScreen] = useState<Screen>(screenOfAddress);
  const toStart = (): void => {
    showInAddress(null);
    setScreen({ name: "start" });
  };

  // A link pasted into the address bar of an open tab changes only the hash: make its world.
  useEffect(() => {
    const onHash = (): void => {
      const next = screenOfAddress();
      if (next.name === "generating") setScreen(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (screen.name === "generating") {
    const shared = screen.shared;
    return (
      <GenerationScreen
        input={screen.input}
        onCancel={toStart}
        onDone={({ world, scene, overlay, index }) =>
          setScreen({
            name: "ready",
            world,
            scene,
            overlay,
            index,
            ...(shared ? { shared } : {}),
          })
        }
      />
    );
  }
  if (screen.name === "ready") {
    return (
      <MapScreen
        world={screen.world}
        scene={screen.scene}
        overlay={screen.overlay}
        index={screen.index}
        {...(screen.shared ? { shared: screen.shared } : {})}
        onNewWorld={toStart}
      />
    );
  }
  return <StartScreen onStart={(input) => setScreen({ name: "generating", input })} />;
}
