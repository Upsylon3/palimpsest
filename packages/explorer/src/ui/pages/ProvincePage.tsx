import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a province: its facts at the viewed year, then its history. */
export function ProvincePage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
