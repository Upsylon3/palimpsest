import { PageFrame, type PageProps } from "./PageFrame.js";

/**
 * The page of a landmass, sea, lake, river, range or volcano: its name, who gave it and when, its
 * size, and for a volcano the times it erupted.
 */
export function FeaturePage(props: PageProps) {
  return (
    <PageFrame {...props} eventsTitle={props.entity.kind === "volcano" ? "Eruptions" : null} />
  );
}
