import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of an innovation: where it first appeared, what it needs, the realms that adopted it and how many know it in the viewed year, then its history. */
export function InnovationPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
