import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a book: what it is, who wrote it and where, what it is about, who has a copy in the viewed year and where copies were lost, then its history. */
export function BookPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
