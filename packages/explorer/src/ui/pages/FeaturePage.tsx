import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a landmass, sea, lake or river: its name, who gave it and when, and its size. */
export function FeaturePage(props: PageProps) {
  return <PageFrame {...props} eventsTitle={null} />;
}
