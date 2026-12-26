import type { EntityRef } from "@palimpsest/core";
import { memo, useEffect, useRef, type KeyboardEvent } from "react";
import { giveFocusBack } from "./canvas-in-view.js";
import { EventPage } from "./pages/EventPage.js";
import { FeaturePage } from "./pages/FeaturePage.js";
import { LanguagePage } from "./pages/LanguagePage.js";
import type { PageProps } from "./pages/PageFrame.js";
import { PeoplePage } from "./pages/PeoplePage.js";
import { ProvincePage } from "./pages/ProvincePage.js";
import { RealmPage } from "./pages/RealmPage.js";
import { SettlementPage } from "./pages/SettlementPage.js";
import { BookPage } from "./pages/BookPage.js";
import { TreasurePage } from "./pages/TreasurePage.js";
import { CharacterPage } from "./pages/CharacterPage.js";
import { DynastyPage } from "./pages/DynastyPage.js";
import { EpidemicPage } from "./pages/EpidemicPage.js";
import { GoodPage } from "./pages/GoodPage.js";
import { InnovationPage } from "./pages/InnovationPage.js";
import { LandmarkPage } from "./pages/LandmarkPage.js";
import { ReligionPage } from "./pages/ReligionPage.js";
import { RoadPage } from "./pages/RoadPage.js";
import { RoutePage } from "./pages/RoutePage.js";
import { WarPage } from "./pages/WarPage.js";
import { WorldPage } from "./pages/WorldPage.js";
import { canGoBack, canGoForward, openPage, type PageHistory } from "./pages/page-history.js";

interface Props extends Omit<PageProps, "entity"> {
  history: PageHistory;
  onBack: () => void;
  onForward: () => void;
  onClose: () => void;
}

/** The page for an entity: one component for each kind. */
function Page(props: PageProps) {
  switch (props.entity.kind) {
    case "world":
      return <WorldPage {...props} />;
    case "realm":
      return <RealmPage {...props} />;
    case "province":
      return <ProvincePage {...props} />;
    case "settlement":
      return <SettlementPage {...props} />;
    case "people":
      return <PeoplePage {...props} />;
    case "language":
      return <LanguagePage {...props} />;
    case "war":
      return <WarPage {...props} />;
    case "event":
      return <EventPage {...props} />;
    case "character":
      return <CharacterPage {...props} />;
    case "dynasty":
      return <DynastyPage {...props} />;
    case "religion":
      return <ReligionPage {...props} />;
    case "landmark":
      return <LandmarkPage {...props} />;
    case "route":
      return <RoutePage {...props} />;
    case "epidemic":
      return <EpidemicPage {...props} />;
    case "innovation":
      return <InnovationPage {...props} />;
    case "road":
      return <RoadPage {...props} />;
    case "good":
      return <GoodPage {...props} />;
    case "book":
      return <BookPage {...props} />;
    case "treasure":
      return <TreasurePage {...props} />;
    default:
      return <FeaturePage {...props} />;
  }
}

/**
 * The page panel: the page of whatever was clicked or linked, at the viewed year, with Back and
 * Forward through the pages opened so far and a button that closes it. It is 380 px wide on the
 * right of a window of 900 px or more and a sheet over the lower part of the map below that
 * (`.page-panel` in the stylesheet); its box never changes with its content, so the names the
 * map draws can keep clear of it. Escape closes it from inside.
 */
/** Memoised: a hover elsewhere re-renders the map screen, not the open page. */
export const PagePanel = memo(function PagePanel({
  history,
  onBack,
  onForward,
  onClose,
  ...rest
}: Props) {
  const entity = openPage(history);
  const open = entity !== null;
  const body = useRef<HTMLDivElement>(null);
  const key = entity === null ? "" : `${entity.kind}:${entity.id}`;
  // The element that had the focus when the panel opened, which gets it back when it closes.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      // The body is not an opener (it has the focus when nothing does): closing falls back to
      // the map canvas then, as it does for an opener that has since gone.
      const at = document.activeElement;
      opener.current = at instanceof HTMLElement && at !== document.body ? at : null;
    } else if (!open && wasOpen.current) {
      const back = opener.current;
      opener.current = null;
      // Unless the focus is somewhere else already: the tour's Next closes a page too.
      if (document.activeElement !== document.body) return;
      giveFocusBack(back);
    }
    wasOpen.current = open;
  }, [open]);
  // Each page starts at its top, with the focus on its title: a keyboard user who followed a link
  // is at the new page, and Escape still closes the panel from there.
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    body.current?.querySelector<HTMLElement>(".page-title")?.focus({ preventScroll: true });
  }, [key]);
  if (entity === null) return null;
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };
  const canBack = canGoBack(history);
  const canForward = canGoForward(history);
  return (
    <aside className="page-panel" aria-label="Page" onKeyDown={onKeyDown}>
      <header className="page-bar">
        <button
          type="button"
          className="page-button"
          aria-disabled={!canBack}
          onClick={() => canBack && onBack()}
        >
          Back
        </button>
        <button
          type="button"
          className="page-button"
          aria-disabled={!canForward}
          onClick={() => canForward && onForward()}
        >
          Forward
        </button>
        <button
          type="button"
          className="page-button page-close"
          aria-label="Close page"
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <div className="page-body" ref={body}>
        <Page key={key} {...rest} entity={entity as EntityRef} />
      </div>
    </aside>
  );
});
