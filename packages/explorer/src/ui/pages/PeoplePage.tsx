import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a people: its facts at the viewed year, then its history. */
export function PeoplePage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
