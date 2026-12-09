import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a realm: its facts at the viewed year, then its history. */
export function RealmPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
