import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a war: its facts at the viewed year, then its history. */
export function WarPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
