import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a great road: its good, its ends, its length and markets in the viewed year, the ways it led before, then its history. */
export function RoadPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
