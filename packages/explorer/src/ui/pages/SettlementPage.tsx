import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of a settlement: its facts at the viewed year, then its history. */
export function SettlementPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
