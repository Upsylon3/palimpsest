import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a good: where it comes from in the viewed year and once came from, how many routes carry it, since when it is traded and its great roads, then its history. */
export function GoodPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
