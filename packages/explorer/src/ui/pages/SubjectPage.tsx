import { PageFrame, type PageProps } from "./PageFrame.js";

/**
 * The page of a character, a house, a faith, a landmark, a route, an epidemic or an innovation:
 * its name and the events it took part in.
 */
export function SubjectPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
