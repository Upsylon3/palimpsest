import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a faith: its origin, what it holds sacred, its holy sites and schisms, and the provinces and realms that follow it in the viewed year, then its history. */
export function ReligionPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
