import type { Stories, World, WorldSettingsInput } from "@palimpsest/core";
import { useEffect, useRef, useState } from "react";
import type { AtlasScene } from "./map/atlas/scene.js";
import type { OverlayScene } from "./map/overlay/overlay-scene.js";
import { startTileWorker, type WorkerTiles } from "./map/tile-client.js";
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
      stories: Stories;
      shared?: SharedView;
      /** The tile worker, which then holds the atlas scene; null when tiles are drawn here. */
      tiles: WorkerTiles | null;
    };

/** A shared link in the address skips the start screen: its world is made at once. */
function screenOfAddress(): Screen {
  const shared = decodeView(window.location.hash);
  return shared === null
    ? { name: "start" }
    : { name: "generating", input: settingsOf(shared), shared };
}

export function App() {
  const [screen, setScreenState] = useState<Screen>(screenOfAddress);
  // Leaving the map ends its tile worker.
  const current = useRef(screen);
  const setScreen = (next: Screen): void => {
    const was = current.current;
    if (was.name === "ready" && was !== next) was.tiles?.terminate();
    current.current = next;
    setScreenState(next);
  };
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
        onDone={({ world, scene, overlay, index, stories }) => {
          // Started here, once per world (an event, not a render): the scene's buffers move to
          // the worker, so it must never be handed over twice.
          const mesh = world.geography.mesh;
          const ready: Screen = {
            name: "ready",
            world,
            scene,
            overlay,
            index,
            stories,
            tiles: null,
            ...(shared ? { shared } : {}),
          };
          // A worker that cannot run never got the scene: this map then draws its own tiles.
          const onFail = (): void => {
            if (current.current === ready) setScreen({ ...ready, tiles: null });
          };
          ready.tiles = startTileWorker(scene, { width: mesh.width, height: mesh.height }, onFail);
          setScreen(ready);
        }}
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
        stories={screen.stories}
        {...(screen.shared ? { shared: screen.shared } : {})}
        tiles={screen.tiles}
        onNewWorld={toStart}
      />
    );
  }
  return <StartScreen onStart={(input) => setScreen({ name: "generating", input })} />;
}
