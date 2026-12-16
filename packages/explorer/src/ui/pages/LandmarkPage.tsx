import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a landmark: its kind, place, builders, why it was begun and its state in the viewed year, then its history. */
export function LandmarkPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
