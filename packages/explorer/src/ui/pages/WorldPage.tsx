import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of the whole world: peoples, realms, the largest settlements and the notable events. */
export function WorldPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="Notable events" />;
}
