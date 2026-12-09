import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a language: its facts at the viewed year, then its history. */
export function LanguagePage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
