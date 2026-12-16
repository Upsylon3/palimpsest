import { PageFrame, type PageProps } from "./PageFrame.js";

/** The page of an epidemic: where and when it began, the realms it reached in order and, once it is over, its toll, then its spread. */
export function EpidemicPage(props: PageProps) {
  return <PageFrame {...props} eventsTitle="History" />;
}
