import type { WorldSettingsInput } from "@palimpsest/core";
import { useEffect, useRef, useState } from "react";
import { startTileWorker, type WorkerTiles } from "./map/tile-client.js";
import { isInTheMaking, worldId, type KeptWorld } from "./saves/kept-world.js";
import { findWorld } from "./saves/store.js";
import type { MadeWorld, WorldSource } from "./worker/protocol.js";
import { GenerationScreen } from "./ui/GenerationScreen.js";
import { MapScreen } from "./ui/MapScreen.js";
import { OpeningScreen, type Opened } from "./ui/OpeningScreen.js";
import { styleToOpen } from "./ui/kept-style.js";
import { NO_WISHES } from "./ui/SettingsDrawer.js";
import { StartScreen } from "./ui/StartScreen.js";
import { decodeView, settingsOf, showInAddress, type SharedView } from "./ui/share.js";
import type { OnWorld } from "./ui/use-world-run.js";
import "./styles/app.css";

type Screen =
  | { name: "start" }
  /** A link is looked up among the kept worlds. */
  | { name: "finding"; shared: SharedView }
  | { name: "generating"; input: WorldSettingsInput; shared?: SharedView }
  | { name: "opening"; source: WorldSource; what: Opened; shared?: SharedView }
  | (MadeWorld & {
      name: "ready";
      /** The entry of the kept world it was opened from; null for a new world and one from a file. */
      from: KeptWorld | null;
      kept: Promise<KeptWorld | null>;
      shared?: SharedView;
      /** The tile worker, which then holds the atlas scene; null when tiles are drawn here. */
      tiles: WorkerTiles | null;
      /** The last picture of the world in the making: it fades once the map is drawn. */
      cover: HTMLCanvasElement | null;
    });

/** A shared link in the address skips the start screen: its world is opened or made at once. */
function screenOfAddress(): Screen {
  const shared = decodeView(window.location.hash);
  return shared === null ? { name: "start" } : { name: "finding", shared };
}

const generating = (input: WorldSettingsInput, shared?: SharedView): Screen => ({
  name: "generating",
  input,
  ...(shared ? { shared } : {}),
});

const opening = (world: KeptWorld, shared?: SharedView): Screen => ({
  name: "opening",
  source: { from: "kept", id: world.id },
  what: world,
  ...(shared ? { shared } : {}),
});

const openingFile = (file: File): Screen => ({
  name: "opening",
  source: { from: "file", file },
  what: { name: file.name, picture: null },
});

/** How long the kept worlds are looked through before the app goes on without them, ms. */
const FIND_LIMIT = 1500;

/** The kept world a link leads to; null when there is none or the browser does not say. */
async function findKept(shared: SharedView): Promise<KeptWorld | null> {
  // Worlds of such a version are always made afresh, but in the end-to-end tests, whose browsers
  // never hold one from another day.
  if (isInTheMaking(shared.version) && import.meta.env.MODE !== "e2e") return null;
  return Promise.race([
    findWorld(worldId(shared)).catch(() => null),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), FIND_LIMIT)),
  ]);
}

export function App() {
  const [screen, setScreenState] = useState<Screen>(screenOfAddress);
  /** What the drawer of the start page stands at, for as long as the page is open. */
  const [wishes, setWishes] = useState(NO_WISHES);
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

  // A link pasted into the address bar of an open tab changes only the hash: go to its world.
  useEffect(() => {
    const onHash = (): void => {
      const next = screenOfAddress();
      if (next.name === "finding") setScreen(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // The very world of the link, if this browser kept it; else one made from its seed.
  useEffect(() => {
    if (screen.name !== "finding") return;
    const { shared } = screen;
    let shown = true;
    void findKept(shared).then((world) => {
      if (!shown) return;
      setScreen(world ? opening(world, shared) : generating(settingsOf(shared), shared));
    });
    return () => {
      shown = false;
    };
  }, [screen]);

  const toMap =
    (from: KeptWorld | null, shared?: SharedView): OnWorld =>
    (made, kept, picture) => {
      // The tile worker is started here, once per world (an event, not a render): the scene's
      // buffers move to it, so it must never be handed over twice.
      const { width, height } = made.world.geography.mesh;
      const ready: Screen = {
        ...made,
        name: "ready",
        from,
        kept,
        tiles: null,
        cover: picture ?? null,
        ...(shared ? { shared } : {}),
      };
      // A worker that cannot run never got the scene: this map then draws its own tiles.
      const onFail = (): void => {
        if (current.current === ready) setScreen({ ...ready, tiles: null });
      };
      ready.tiles = startTileWorker(made.scene, { width, height }, onFail);
      setScreen(ready);
    };

  switch (screen.name) {
    case "start":
      return (
        <StartScreen
          wishes={wishes}
          onWishes={setWishes}
          onStart={(input) => {
            // The same seed again would only make the same world.
            setWishes({ ...wishes, seed: "" });
            setScreen(generating(input));
          }}
          onOpen={(world) => setScreen(opening(world))}
          onFile={(file) => setScreen(openingFile(file))}
        />
      );
    case "finding":
      return (
        <main className="screen opening">
          <h1>Palimpsest</h1>
        </main>
      );
    case "generating":
      return (
        <GenerationScreen
          input={screen.input}
          style={styleToOpen(screen.shared)}
          onCancel={toStart}
          onWorld={toMap(null, screen.shared)}
        />
      );
    case "opening":
      return (
        <OpeningScreen
          source={screen.source}
          what={screen.what}
          onCancel={toStart}
          onWorld={toMap("id" in screen.what ? screen.what : null, screen.shared)}
          onMakeAgain={(world) => setScreen(generating(settingsOf(world), screen.shared))}
        />
      );
    case "ready":
      return (
        <MapScreen
          world={screen.world}
          scene={screen.scene}
          overlay={screen.overlay}
          index={screen.index}
          stories={screen.stories}
          // The reader of a kept world has seen its tour.
          opensTour={screen.shared === undefined && screen.from === null}
          kept={screen.kept}
          wasSaved={screen.from?.saved ?? false}
          {...(screen.shared ? { shared: screen.shared } : {})}
          tiles={screen.tiles}
          cover={screen.cover}
          onNewWorld={toStart}
        />
      );
  }
}
